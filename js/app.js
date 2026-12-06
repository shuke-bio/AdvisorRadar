/* 应用主逻辑 */
(function () {
  'use strict';

  const DATA = window.ADVISOR_DATA;
  if (!DATA) { document.body.innerHTML = '<p style="padding:40px">数据未加载：请确认 js/data.js 存在。</p>'; return; }

  const $ = s => document.querySelector(s);
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} }
  };

  /* ---------- 数据源：内置示例 + 用户导入 ---------- */
  const SCHOOLS = {};
  const SCHOOL_ORDER = {};
  DATA.meta.schools.forEach((s, i) => {
    SCHOOLS[s.code] = s;
    SCHOOL_ORDER[s.code] = i;
  });

  let CUSTOM = store.get('ar_custom', []);
  let USE_BUILTIN = store.get('ar_use_builtin', true);

  function ensureSchool(code, name) {
    if (!SCHOOLS[code]) {
      SCHOOLS[code] = { code, name: name || code, city: '', colleges: [], domains: [] };
      if (SCHOOL_ORDER[code] === undefined) SCHOOL_ORDER[code] = 900 + Object.keys(SCHOOLS).length;
    }
  }

  function buildAll() {
    const out = [];
    if (USE_BUILTIN) {
      out.push(...DATA.teachers);
      out.push(...(DATA.doubts || []).map(d => ({
        id: 'doubt-' + d.school + '-' + d.name,
        name: d.name, name_raw: d.name_raw, school: d.school,
        college: SCHOOLS[d.school] ? SCHOOLS[d.school].colleges[0] : '',
        dept: '', title: '', honors: [], degree: 'unknown',
        direction: '', papers: '', status: '', tier: 'doubt',
        reason: d.reason, url: ''
      })));
    }
    CUSTOM.forEach(t => {
      ensureSchool(t.school, t.school);
      out.push(t);
    });
    return out;
  }

  let ALL = buildAll();

  Match.init(window.SYNONYMS, window.STOPWORDS);

  const state = {
    q: '',
    schools: new Set(),
    colleges: new Set(),
    crops: new Set(),
    degrees: new Set(),
    verifiedOnly: false,
    includeNotes: true,
    includeDoubt: false,
    starOnly: false,
    sort: 'score',
    starred: new Set(store.get('ar_starred', [])),
    open: new Set()
  };

  const DEG_ORDER = ['phd', 'both', 'msc', 'cross', 'uncertain', 'unknown'];
  const DEG_LABEL = Match.DEGREE_LABEL;
  const RANK_ORDER = { '教授': 1, '研究员': 1, '副教授': 2, '副研究员': 2, '副研': 2, '讲师': 3, '助理研究员': 3 };

  // 同一姓名出现在多个单位（双聘）时提示，避免重复联系
  let NAME_COUNT = {};
  function recomputeNameCount() {
    NAME_COUNT = {};
    ALL.filter(t => t.tier !== 'doubt').forEach(t => {
      NAME_COUNT[t.name] = (NAME_COUNT[t.name] || 0) + 1;
    });
  }
  recomputeNameCount();

  /* ---------- 头部信息 ---------- */
  function renderHead() {
    const n = ALL.filter(t => t.tier !== 'doubt').length;
    const m = new Set(ALL.filter(t => t.tier !== 'doubt').map(t => t.school)).size;
    $('#headMeta').innerHTML = USE_BUILTIN
      ? `<b>${n}</b> 位导师 · <b>${m}</b> 所院校 · 数据更新 ${DATA.meta.generatedAt || ''}`
      : `<b>${n}</b> 位导师 · 来自你导入的数据`;
  }

  /* ---------- 快捷区：作物 + 方向，都从当前数据集统计，不预设领域 ---------- */
  const GROUP_MAP = {};
  (window.SYNONYMS || []).forEach(g => { GROUP_MAP[g.id] = g; });
  let chipsDirty = true;

  function renderChips() {
    if (!chipsDirty) return;
    chipsDirty = false;
    const box = $('#quickChips');
    box.innerHTML = '';

    const rows = ALL.filter(t => t.tier !== 'doubt');

    // 作物维度
    const cropCnt = Object.create(null);
    rows.forEach(t => (t.crops || []).forEach(c => { cropCnt[c] = (cropCnt[c] || 0) + 1; }));
    const crops = Object.entries(cropCnt).sort((a, b) => b[1] - a[1]).slice(0, 7);

    if (crops.length) {
      const lab = document.createElement('span');
      lab.className = 'label';
      lab.textContent = '作物：';
      box.appendChild(lab);
      crops.forEach(([c, n]) => {
        const b = document.createElement('button');
        b.className = 'chip crop-chip' + (state.crops.has(c) ? ' on' : '');
        b.textContent = c;
        b.title = `${n} 位导师以${c}为主要研究对象，点击筛选`;
        b.onclick = () => {
          state.crops.has(c) ? state.crops.delete(c) : state.crops.add(c);
          render();
        };
        box.appendChild(b);
      });
    }

    // 方向维度
    const cnt = Object.create(null);
    rows.forEach(t => {
      const q = Match.parseQuery(t.direction || '');
      for (const k of q.groups.keys()) cnt[k] = (cnt[k] || 0) + 1;
    });
    const top = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 8);

    if (top.length) {
      const lab = document.createElement('span');
      lab.className = 'label';
      lab.textContent = '方向：';
      box.appendChild(lab);
      top.forEach(([id, n]) => {
        const g = GROUP_MAP[id];
        if (!g) return;
        const term = (g.core && g.core[0]) || g.label;
        const b = document.createElement('button');
        b.className = 'chip';
        b.textContent = g.label;
        b.title = `${n} 位导师命中该方向，点击按此筛选`;
        b.onclick = () => {
          const same = $('#q').value.trim() === term;
          $('#q').value = same ? '' : term;
          state.q = $('#q').value.trim();
          syncSearchBox();
          render();
        };
        box.appendChild(b);
      });
    }

    box.style.display = box.children.length ? '' : 'none';
  }

  /* ---------- 搜索框 ---------- */
  const input = $('#q');
  const box = $('#searchbox');
  let timer = null;

  function syncSearchBox() {
    box.classList.toggle('has-value', !!input.value.trim());
    document.querySelectorAll('#quickChips .chip').forEach(c => {
      c.classList.toggle('on', c.textContent === input.value.trim());
    });
  }

  input.addEventListener('input', () => {
    syncSearchBox();
    clearTimeout(timer);
    timer = setTimeout(() => { state.q = input.value.trim(); render(); }, 180);
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') { state.q = input.value.trim(); render(); }
    if (e.key === 'Escape') { input.value = ''; state.q = ''; syncSearchBox(); render(); }
  });
  $('#goBtn').onclick = () => { state.q = input.value.trim(); render(); };
  $('#clearBtn').onclick = () => {
    input.value = ''; state.q = ''; syncSearchBox(); render(); input.focus();
  };

  /* ---------- 筛选栏 ---------- */
  function basePool() {
    // 学院/类型的计数基于院校筛选
    return ALL.filter(t => t.tier !== 'doubt')
      .filter(t => !state.schools.size || state.schools.has(t.school));
  }

  // 名称不含"学院"的（研究所/研究院本身）不属于院系层级，不在学院筛选中重复列出
  function isPseudoCollege(c, pool) {
    return !/学院/.test(c);
  }

  function renderFilters() {
    const el = $('#filters');
    const sc = el.scrollTop;
    const pool = basePool();

    // 院校计数
    const schoolCount = {};
    ALL.filter(t => t.tier !== 'doubt').forEach(t => {
      schoolCount[t.school] = (schoolCount[t.school] || 0) + 1;
    });

    // 学院计数（受院校筛选影响）
    const collegeCount = {};
    pool.forEach(t => {
      if (!t.college) return;
      collegeCount[t.college] = (collegeCount[t.college] || 0) + 1;
    });
    // 清理失效的学院选择
    Array.from(state.colleges).forEach(c => {
      if (!(c in collegeCount) || isPseudoCollege(c, pool)) state.colleges.delete(c);
    });

    // 类型计数
    const degCount = {};
    pool.forEach(t => { degCount[t.degree] = (degCount[t.degree] || 0) + 1; });

    let html = '';

    const schoolCodes = Object.keys(schoolCount)
      .sort((a, b) => (SCHOOL_ORDER[a] ?? 999) - (SCHOOL_ORDER[b] ?? 999));

    html += `<div class="fgroup">
      <h3>院校 <button data-act="clear-school">清空</button></h3>`;
    schoolCodes.forEach(code => {
      const n = schoolCount[code] || 0;
      const nm = SCHOOLS[code] ? SCHOOLS[code].name : code;
      html += `<label class="opt${n ? '' : ' disabled'}">
        <input type="checkbox" data-kind="school" value="${Match.escapeHtml(code)}"${state.schools.has(code) ? ' checked' : ''}>
        <span>${Match.escapeHtml(nm)}</span><span class="n">${n}</span></label>`;
    });
    html += `</div>`;

    const colleges = Object.keys(collegeCount)
      .filter(c => !isPseudoCollege(c, pool))
      .sort((a, b) => collegeCount[b] - collegeCount[a]);
    if (colleges.length) {
      html += `<div class="fgroup"><h3>学院 <button data-act="clear-college">清空</button></h3>`;
      colleges.forEach(c => {
        html += `<label class="opt">
          <input type="checkbox" data-kind="college" value="${c}"${state.colleges.has(c) ? ' checked' : ''}>
          <span>${c}</span><span class="n">${collegeCount[c]}</span></label>`;
      });
      html += `</div>`;
    }

    // 作物计数（受院校筛选影响）
    const cropCount = {};
    pool.forEach(t => (t.crops || []).forEach(c => { cropCount[c] = (cropCount[c] || 0) + 1; }));
    const cropList = Object.keys(cropCount).sort((a, b) => cropCount[b] - cropCount[a]);
    if (cropList.length) {
      html += `<div class="fgroup"><h3>作物 <button data-act="clear-crop">清空</button></h3>`;
      cropList.forEach(c => {
        html += `<label class="opt">
          <input type="checkbox" data-kind="crop" value="${Match.escapeHtml(c)}"${state.crops.has(c) ? ' checked' : ''}>
          <span>${Match.escapeHtml(c)}</span><span class="n">${cropCount[c]}</span></label>`;
      });
      html += `</div>`;
    }

    html += `<div class="fgroup"><h3>导师类型</h3>`;
    DEG_ORDER.forEach(d => {
      const n = degCount[d] || 0;
      if (!n) return;
      html += `<label class="opt">
        <input type="checkbox" data-kind="degree" value="${d}"${state.degrees.has(d) ? ' checked' : ''}>
        <span>${DEG_LABEL[d]}</span><span class="n">${n}</span></label>`;
    });
    html += `</div>`;

    html += `<div class="fgroup"><h3>数据范围</h3>
      <label class="opt"><input type="checkbox" id="fVerified"${state.verifiedOnly ? ' checked' : ''}><span>只看已核实</span></label>`;
    if (USE_BUILTIN) {
      html += `<label class="opt"><input type="checkbox" id="fNotes"${state.includeNotes ? ' checked' : ''}><span>包含附注硕导层</span></label>
        <label class="opt"><input type="checkbox" id="fDoubt"${state.includeDoubt ? ' checked' : ''}><span>包含存疑名单</span></label>
        <div class="fnote">「附注硕导层」含副教授/副研等硕导或青年 PI，可能是更实际的联系人。</div>`;
    }
    html += `</div>`;

    el.innerHTML = html;
    el.scrollTop = sc;

    el.querySelectorAll('input[type=checkbox][data-kind]').forEach(cb => {
      cb.onchange = () => {
        const set = cb.dataset.kind === 'school' ? state.schools
          : cb.dataset.kind === 'college' ? state.colleges
            : cb.dataset.kind === 'crop' ? state.crops : state.degrees;
        cb.checked ? set.add(cb.value) : set.delete(cb.value);
        render();
      };
    });
    el.querySelectorAll('[data-act]').forEach(b => {
      b.onclick = () => {
        if (b.dataset.act === 'clear-school') state.schools.clear();
        if (b.dataset.act === 'clear-college') state.colleges.clear();
        if (b.dataset.act === 'clear-crop') state.crops.clear();
        render();
      };
    });
    const fv = el.querySelector('#fVerified');
    if (fv) fv.onchange = () => { state.verifiedOnly = fv.checked; render(); };
    const fn = el.querySelector('#fNotes');
    if (fn) fn.onchange = () => { state.includeNotes = fn.checked; render(); };
    const fd = el.querySelector('#fDoubt');
    if (fd) fd.onchange = () => { state.includeDoubt = fd.checked; render(); };
  }

  /* ---------- 移动端筛选折叠 ---------- */
  const filtersToggle = $('#filtersToggle');
  filtersToggle.onclick = () => {
    const open = $('#filters').classList.toggle('open');
    filtersToggle.classList.toggle('open', open);
    filtersToggle.setAttribute('aria-expanded', String(open));
  };

  function updateFilterToggle() {
    const n = state.schools.size + state.colleges.size + state.crops.size + state.degrees.size +
      (state.verifiedOnly ? 1 : 0) + (state.includeNotes ? 0 : 1) + (state.includeDoubt ? 1 : 0);
    $('#ftCount').textContent = n ? `已选 ${n} 项` : '';
  }

  /* ---------- 结果 ---------- */
  function schoolName(code) {
    return SCHOOLS[code] ? SCHOOLS[code].name : code;
  }

  function currentResults() {
    const filters = {
      schools: state.schools,
      colleges: state.colleges,
      crops: state.crops,
      degrees: state.degrees,
      verifiedOnly: state.verifiedOnly,
      includeNotes: state.includeNotes,
      includeDoubt: state.includeDoubt
    };
    let rows = Match.search(ALL, state.q, filters);
    if (state.starOnly) rows = rows.filter(r => state.starred.has(r.t.id));

    // 排序
    const byScore = state.q && state.sort === 'score';
    if (!byScore) {
      const bySchool = (a, b) =>
        (SCHOOL_ORDER[a.t.school] ?? 99) - (SCHOOL_ORDER[b.t.school] ?? 99) ||
        a.t.name.localeCompare(b.t.name, 'zh');
      const cmp = {
        school: bySchool,
        name: (a, b) => a.t.name.localeCompare(b.t.name, 'zh'),
        title: (a, b) => (RANK_ORDER[a.t.title] || 9) - (RANK_ORDER[b.t.title] || 9) ||
          a.t.name.localeCompare(b.t.name, 'zh'),
        score: bySchool
      }[state.sort] || ((a, b) => 0);
      rows.sort(cmp);
      // 主要名单优先
      rows.sort((a, b) => (a.t.tier === 'main' ? 0 : 1) - (b.t.tier === 'main' ? 0 : 1));
    }
    return rows;
  }

  function badgeHtml(t) {
    let h = '';
    if (t.degree && DEG_LABEL[t.degree]) {
      h += `<span class="badge ${t.degree}">${DEG_LABEL[t.degree]}</span>`;
    }
    if ((t.honors || []).some(x => /院士/.test(x))) h += `<span class="badge star">院士</span>`;
    (t.honors || []).slice(0, 2).forEach(x => {
      if (!/院士/.test(x)) h += `<span class="badge honor">${Match.escapeHtml(x)}</span>`;
    });
    if (t.tier === 'note') h += `<span class="badge msc">附注层</span>`;
    if ((t.crops || []).length) h += `<span class="badge crop">${Match.escapeHtml(t.crops.slice(0, 2).join('/'))}</span>`;
    if (t.imported) h += `<span class="badge imported">导入</span>`;
    if ((NAME_COUNT[t.name] || 0) > 1) h += `<span class="badge honor">多单位双聘</span>`;
    return h;
  }

  function searchUrl(t) {
    if (t.url) return t.url;
    const sn = SCHOOLS[t.school] ? SCHOOLS[t.school].name : '';
    const q = [t.name, sn, t.college, '教师'].filter(Boolean).join(' ');
    return 'https://www.bing.com/search?q=' + encodeURIComponent(q);
  }

  function cardHtml(r, hasQuery) {
    const t = r.t;
    const sn = SCHOOLS[t.school] ? SCHOOLS[t.school].name : t.school;
    const starred = state.starred.has(t.id);
    const open = state.open.has(t.id);
    const hits = r.hits || [];

    const hitTags = hits.slice(0, 6).map(h =>
      `<span class="hit" title="命中字段：${h.field}">${Match.escapeHtml(h.label)}</span>`).join('');

    const dirHtml = t.direction
      ? Match.highlight(t.direction, hits)
      : (t.reason ? `<span style="color:var(--muted)">${Match.escapeHtml(t.reason)}</span>` : '');

    const pct = hasQuery ? r.percent : 0;
    const bar = hasQuery && pct
      ? `<span class="scorebar" style="opacity:${(0.25 + pct / 140).toFixed(2)}"></span>` : '';

    const statusCls = /待核实|未核|不明|未见|存疑/.test(t.status) ? 'status-warn' : 'status-ok';

    return `<article class="card${open ? ' open' : ''}${starred ? ' is-starred' : ''}" data-id="${t.id}">
      ${bar}
      <div class="card-head">
        <div class="who">
          <h3>${Match.escapeHtml(t.name)}</h3>
          <span class="rank">${Match.escapeHtml(t.title || '')}</span>
          ${badgeHtml(t)}
        </div>
        ${hasQuery ? `<div class="score"><span class="pct">${pct}</span><span class="pct-l">匹配度</span></div>` : ''}
      </div>
      <div class="affil">${Match.escapeHtml(sn)}${t.college ? `<span class="sep">·</span>${Match.escapeHtml(t.college)}` : ''}</div>
      ${dirHtml ? `<p class="dir">${dirHtml}</p>` : ''}
      ${hitTags ? `<div class="hits">${hitTags}</div>` : ''}
      <div class="card-foot">
        <button class="toggle" data-toggle="${t.id}">${open ? '收起' : '查看详情'}</button>
        <button class="star-btn${starred ? ' on' : ''}" data-star="${t.id}">${starred ? '已收藏' : '收藏'}</button>
        <a class="ext" href="${searchUrl(t)}" target="_blank" rel="noopener">${t.url ? '官网主页 ↗' : '搜索此人 ↗'}</a>
      </div>
      <div class="detail">
        <dl>
          ${t.dept ? `<dt>单位</dt><dd>${Match.escapeHtml(t.dept)}</dd>` : ''}
          ${t.direction ? `<dt>研究方向</dt><dd>${Match.escapeHtml(t.direction)}</dd>` : ''}
          ${t.papers ? `<dt>代表成果</dt><dd>${Match.escapeHtml(t.papers)}</dd>` : ''}
          ${t.status ? `<dt>核实状态</dt><dd class="${statusCls}">${Match.escapeHtml(t.status)}</dd>` : ''}
          ${hasQuery && hits.length ? `<dt>匹配依据</dt><dd>${hits.map(h =>
            `${Match.escapeHtml(h.label)}<span style="color:var(--faint)">（${h.field === 'direction' ? '研究方向' : h.field === 'papers' ? '代表成果' : h.field === 'status' ? '核实备注' : '单位头衔'}命中：${Match.escapeHtml(h.terms.join('、'))}）</span>`
          ).join('；')}</dd>` : ''}
        </dl>
        ${t.degree === 'uncertain' || t.degree === 'unknown'
          ? `<div class="warning">此条导师资格待核实：请联系学院研究生秘书确认当年是否招生。</div>` : ''}
        ${t.tier === 'note' ? `<div class="warning">此条来自文档附注（硕导/青年 PI 层），学院与导师资格需二次确认。</div>` : ''}
        ${t.tier === 'doubt' ? `<div class="warning">此条属存疑名单，仅记录事实与不确定点，未做取舍判断。</div>` : ''}
      </div>
    </article>`;
  }

  function render() {
    renderHead();
    renderChips();
    renderFilters();
    updateFilterToggle();
    const hasQuery = !!state.q;
    const rows = currentResults();

    // 统计
    const n = rows.length;
    const hint = hasQuery
      ? `按方向契合度排序 · 关键词「${Match.escapeHtml(state.q)}」`
      : `全部名单 · 未输入方向时按院校排列`;
    $('#count').innerHTML = `<b>${n}</b> 位 <span class="hint">${hint}</span>`;

    // 列表
    const list = $('#list');
    if (!n) {
      list.innerHTML = `<div class="empty">
        <h3>没有匹配的导师</h3>
        <p>试试放宽关键词，或取消部分筛选条件。</p>
        <p style="margin-top:10px">例如把「水稻耐盐萌发 GWAS」拆成「耐盐」和「GWAS」分别看。</p>
        <button class="chip" onclick="document.getElementById('clearBtn').click()">清空条件重来</button>
      </div>`;
    } else {
      list.innerHTML = rows.map(r => cardHtml(r, hasQuery)).join('');
    }

    // 存疑名单来自内置数据集，用户导入自己的数据时不显示
    const db = $('#doubtBox');
    const dl = $('#doubtList');
    const doubtRows = USE_BUILTIN ? (DATA.doubts || []).filter(d =>
      (!state.schools.size || state.schools.has(d.school))) : [];
    $('#doubtSummary').textContent =
      `存疑与待核实名单（${doubtRows.length} 条）— 未纳入上方结果，点击展开`;
    dl.innerHTML = doubtRows.map(d => {
      const sn = SCHOOLS[d.school] ? SCHOOLS[d.school].name : d.school;
      return `<li><b>${Match.escapeHtml(d.name_raw || d.name)}</b>
        <span style="color:var(--faint)"> · ${sn}</span>
        <span class="r">${Match.escapeHtml(d.reason)}</span></li>`;
    }).join('');

    db.style.display = (USE_BUILTIN && doubtRows.length) ? '' : 'none';

    // 事件委托
    list.querySelectorAll('[data-toggle]').forEach(b => {
      b.onclick = () => {
        const id = b.dataset.toggle;
        state.open.has(id) ? state.open.delete(id) : state.open.add(id);
        const card = list.querySelector(`[data-id="${CSS.escape(id)}"]`);
        if (card) {
          card.classList.toggle('open');
          b.textContent = card.classList.contains('open') ? '收起' : '查看详情';
        }
      };
    });
    list.querySelectorAll('[data-star]').forEach(b => {
      b.onclick = () => {
        const id = b.dataset.star;
        if (state.starred.has(id)) state.starred.delete(id); else state.starred.add(id);
        store.set('ar_starred', Array.from(state.starred));
        b.classList.toggle('on', state.starred.has(id));
        b.textContent = state.starred.has(id) ? '已收藏' : '收藏';
        const card = list.querySelector(`[data-id="${CSS.escape(id)}"]`);
        if (card) card.classList.toggle('is-starred', state.starred.has(id));
      };
    });

    db.style.display = doubtRows.length ? '' : 'none';
  }

  /* ---------- 数据管理：导入自己的名单 ---------- */
  const COL_ALIASES = {
    name: ['姓名', '名字', '教师姓名', '导师姓名', 'name'],
    school: ['学校', '院校', '学校名称', '单位名称', 'school', 'university'],
    college: ['学院', '院系', '系所', '部门', 'college', 'department', 'faculty'],
    crops: ['作物', '研究对象', '物种', 'crop', 'species'],
    title: ['职称', '职位', '职务', 'title'],
    degree: ['导师类型', '导师类别', '博导硕导', '类型', 'degree', 'type'],
    direction: ['研究方向', '研究领域', '研究兴趣', '方向', 'direction', 'research'],
    papers: ['代表作', '代表成果', '近年成果', '论文', 'papers', 'publications'],
    status: ['备注', '状态', '说明', 'status', 'note', 'remark']
  };

  function detectDelim(line) {
    const t = (line.match(/\t/g) || []).length;
    const c = (line.match(/,/g) || []).length;
    return t >= c ? '\t' : ',';
  }

  /** 解析 CSV / TSV，支持双引号包裹与转义 */
  function parseDelimited(text) {
    const d = detectDelim(String(text).split('\n')[0] || '');
    const rows = [];
    let row = [], field = '', inQ = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQ) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false;
        } else field += ch;
      } else if (ch === '"') {
        inQ = true;
      } else if (ch === d) {
        row.push(field); field = '';
      } else if (ch === '\n') {
        row.push(field); rows.push(row); row = []; field = '';
      } else if (ch !== '\r') {
        field += ch;
      }
    }
    if (field.length || row.length) { row.push(field); rows.push(row); }
    return rows.filter(r => r.some(c => String(c).trim() !== ''));
  }

  function parseDegreeStr(s) {
    s = String(s || '');
    if (/博[（(]?硕|博导兼硕导|博硕/.test(s)) return 'both';
    if (/博导|博士生导师|博士研究生导师|博士/.test(s)) return 'phd';
    if (/硕导|硕士生导师|硕士研究生导师|硕士/.test(s)) return 'msc';
    return 'unknown';
  }

  function rowsToRecords(rows) {
    if (!rows.length) throw new Error('内容为空');
    const header = rows[0].map(h => String(h).trim());
    const idx = {};
    header.forEach((h, i) => {
      for (const key of Object.keys(COL_ALIASES)) {
        if (idx[key] !== undefined) continue;
        if (COL_ALIASES[key].some(a => h === a || h.indexOf(a) !== -1)) { idx[key] = i; return; }
      }
    });
    if (idx.name === undefined) throw new Error('没找到「姓名」列，请检查第一行表头');

    const pick = (r, k) => (idx[k] !== undefined ? String(r[idx[k]] || '').trim() : '');
    const out = [];
    rows.slice(1).forEach((r, i) => {
      const name = pick(r, 'name');
      if (!name) return;
      const school = pick(r, 'school') || '未标注学校';
      const cropRaw = pick(r, 'crops');
      out.push({
        id: 'imp-' + Date.now().toString(36) + '-' + i,
        name, school, schoolName: school,
        college: pick(r, 'college'), collegeGuessed: false, dept: '',
        crops: cropRaw ? cropRaw.split(/[、,，/;；\s]+/).filter(Boolean) : [],
        title: pick(r, 'title'), honors: [],
        degree: parseDegreeStr(pick(r, 'degree')),
        direction: pick(r, 'direction'),
        papers: pick(r, 'papers'),
        status: pick(r, 'status') || '用户导入',
        tier: 'main', url: '', imported: true
      });
    });
    if (!out.length) throw new Error('没有解析到有效数据行');
    return out;
  }

  function rebuild() {
    ALL = buildAll();
    recomputeNameCount();
    chipsDirty = true;
    Array.from(state.schools).forEach(c => { if (!SCHOOLS[c]) state.schools.delete(c); });
    Array.from(state.colleges).forEach(c => {
      if (!ALL.some(t => t.college === c)) state.colleges.delete(c);
    });
    Array.from(state.crops).forEach(c => {
      if (!ALL.some(t => (t.crops || []).includes(c))) state.crops.delete(c);
    });
    render();
  }

  const modal = $('#dataModal');

  function refreshModal() {
    const active = ALL.filter(t => t.tier !== 'doubt').length;
    $('#dsStat').innerHTML =
      `<span>内置示例 <b>${USE_BUILTIN ? DATA.teachers.length : 0}</b></span>` +
      `<span>我的数据 <b>${CUSTOM.length}</b></span>` +
      `<span>当前生效 <b>${active}</b></span>`;
    $('#customHint').textContent = CUSTOM.length
      ? `已导入 ${CUSTOM.length} 条，保存在本机浏览器（换电脑需重新导入或导出 JSON 迁移）。`
      : '尚未导入数据。';
    $('#useBuiltin').checked = USE_BUILTIN;
  }

  function openModal() { modal.hidden = false; refreshModal(); }
  function closeModal() { modal.hidden = true; }

  $('#dataBtn').onclick = openModal;
  $('#modalClose').onclick = closeModal;
  modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (!modal.hidden) closeModal();
    const nm = document.getElementById('noticeModal');
    if (nm && !nm.hidden) nm.hidden = true;
  });

  function doImport(text) {
    const msg = $('#importMsg');
    try {
      const recs = rowsToRecords(parseDelimited(text));
      const key = t => t.school + '|' + t.name;
      const map = new Map(CUSTOM.map(t => [key(t), t]));
      recs.forEach(t => map.set(key(t), t));
      CUSTOM = Array.from(map.values());
      store.set('ar_custom', CUSTOM);

      // 首次导入即切到"只用自己的数据"，避免示例数据干扰
      const switched = USE_BUILTIN;
      if (switched) { USE_BUILTIN = false; store.set('ar_use_builtin', false); }

      rebuild();
      refreshModal();
      msg.className = 'mmsg';
      msg.textContent = `已导入 ${recs.length} 条` + (switched ? '，已隐藏内置示例' : '');
      $('#fileInput').value = '';
    } catch (e) {
      msg.className = 'mmsg err';
      msg.textContent = e.message;
    }
  }

  $('#importBtn').onclick = () => {
    const t = $('#pasteBox').value.trim();
    if (!t) { $('#importMsg').className = 'mmsg err'; $('#importMsg').textContent = '请先粘贴表格或选择文件'; return; }
    doImport(t);
  };

  $('#fileInput').onchange = e => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => doImport(String(r.result));
    r.readAsText(f, 'utf-8');
  };

  $('#useBuiltin').onchange = e => {
    USE_BUILTIN = e.target.checked;
    store.set('ar_use_builtin', USE_BUILTIN);
    rebuild();
    refreshModal();
  };

  function download(content, filename, mime) {
    const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  $('#tplBtn').onclick = () => {
    const csv = '姓名,学校,学院,作物,职称,导师类型,研究方向,备注\n' +
      '张三,示例大学,农学院,玉米,教授,博导,"玉米耐密植遗传基础、产量性状解析",示例行（可删除）\n' +
      '李四,示例大学,生命科学学院,拟南芥,研究员,博导,"植物激素信号转导、开花时间调控",示例行（可删除）\n' +
      '王五,示例大学,计算机学院,,副教授,硕导,"机器学习、图神经网络",作物列可留空，示例行（可删除）\n';
    download('\ufeff' + csv, '导师名单模板.csv', 'text/csv;charset=utf-8');
  };

  $('#exportJsonBtn').onclick = () => {
    if (!CUSTOM.length) { alert('还没有导入的数据。'); return; }
    download(JSON.stringify({ teachers: CUSTOM, exportedAt: new Date().toISOString() }, null, 1),
      `我的导师数据_${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
  };

  $('#clearCustomBtn').onclick = () => {
    if (!CUSTOM.length) return;
    if (!confirm(`确定清空导入的 ${CUSTOM.length} 条数据？此操作不可撤销。`)) return;
    CUSTOM = [];
    store.del('ar_custom');
    rebuild();
    refreshModal();
  };

  /* ---------- 招生公告 ---------- */
  const noticeModal = $('#noticeModal');

  function renderNotices() {
    const N = window.ADVISOR_NOTICES;
    const body = $('#noticeBody');
    if (!N || !N.items || !N.items.length) {
      body.innerHTML = `<p class="mhint">还没有公告数据。在项目目录运行<br>
        <code>python scripts/collect/notice.py</code><br>抓取各校研究生院的最新公告。</p>`;
      return;
    }

    const nc = N.newCount || 0;
    let banner;
    if (N.firstRun) {
      banner = `首次采集，已作为基线（${N.items.length} 条）。之后每次重跑会把新出现的公告标出来。`;
    } else if (nc) {
      banner = `本次新增 <b>${nc}</b> 条公告，已在下面用「NEW」标出。`;
    } else {
      banner = `与上次采集（${Match.escapeHtml(N.prevFetchedAt || '')}）相比，没有新公告。`;
    }

    // 按学校分组，组内新增优先
    const bySchool = {};
    N.items.forEach(it => {
      (bySchool[it.school] = bySchool[it.school] || []).push(it);
    });
    Object.keys(bySchool).forEach(s => {
      bySchool[s].sort((a, b) => (b.isNew ? 1 : 0) - (a.isNew ? 1 : 0));
    });

    let html = `<p class="mhint">采集于 ${Match.escapeHtml(N.fetchedAt || '')}。${banner}<br>
      公告以学校官网为准，点击标题跳转原文；重跑 <code>python scripts/collect/notice.py</code> 可更新并检测新增。</p>`;

    Object.keys(bySchool).forEach(school => {
      html += `<section class="msec"><h4>${Match.escapeHtml(school)}</h4><ul class="notice-list">`;
      bySchool[school].forEach(it => {
        html += `<li>${it.date ? `<span class="notice-date">${Match.escapeHtml(it.date)}</span>` : ''}
          ${it.isNew ? '<span class="notice-new">NEW</span>' : ''}
          <a href="${Match.escapeHtml(it.url)}" target="_blank" rel="noopener">${Match.escapeHtml(it.title)}</a>
          <span class="notice-ch">${Match.escapeHtml(it.channel || '')}</span></li>`;
      });
      html += `</ul></section>`;
    });
    body.innerHTML = html;
  }

  // 有新公告时，工具栏按钮上给个提示
  (function markNoticeBadge() {
    const N = window.ADVISOR_NOTICES;
    const btn = $('#noticeBtn');
    if (!N || !N.newCount || btn.dataset.marked) return;
    btn.textContent = `公告 · ${N.newCount} 新`;
    btn.classList.add('has-new');
    btn.dataset.marked = '1';
  })();

  $('#noticeBtn').onclick = () => { noticeModal.hidden = false; renderNotices(); };
  $('#noticeClose').onclick = () => { noticeModal.hidden = true; };
  noticeModal.addEventListener('click', e => { if (e.target === noticeModal) noticeModal.hidden = true; });

  /* ---------- 排序 / 收藏 / 导出 ---------- */
  $('#sortSel').onchange = e => { state.sort = e.target.value; render(); };
  $('#starOnly').onchange = e => { state.starOnly = e.target.checked; render(); };

  function csvCell(v) {
    const s = String(v == null ? '' : v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  $('#exportBtn').onclick = () => {
    const rows = currentResults();
    if (!rows.length) { alert('当前没有结果可导出。'); return; }
    const head = ['姓名', '职称', '导师类型', '作物', '院校', '学院', '单位', '研究方向', '代表成果', '核实状态', '匹配度'];
    const lines = [head.join(',')];
    rows.forEach(r => {
      const t = r.t;
      const sn = SCHOOLS[t.school] ? SCHOOLS[t.school].name : t.school;
      lines.push([
        t.name, t.title || '', DEG_LABEL[t.degree] || '', (t.crops || []).join('/'), sn, t.college || '',
        t.dept || '', t.direction || t.reason || '', t.papers || '', t.status || '',
        state.q ? r.percent : ''
      ].map(csvCell).join(','));
    });
    const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = URL.createObjectURL(blob);
    a.download = `导师筛选_${state.q ? state.q.replace(/\s+/g, '-') + '_' : ''}${stamp}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  /* ---------- 启动 ---------- */
  // 窄屏缩短 placeholder，避免被截断
  if (window.innerWidth < 560) {
    input.placeholder = '输入方向，如：耐盐 GWAS';
  }

  // 从 URL hash 恢复查询，便于分享
  if (location.hash.length > 1) {
    const q = decodeURIComponent(location.hash.slice(1));
    if (q && q !== 'undefined') { input.value = q; state.q = q; syncSearchBox(); }
  }
  window.addEventListener('hashchange', () => {
    const q = decodeURIComponent(location.hash.slice(1));
    if (q !== state.q) { input.value = q; state.q = q; syncSearchBox(); render(); }
  });

  render();
})();
