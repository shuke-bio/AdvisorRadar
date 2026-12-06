/* 匹配引擎：基于同义词组的加权打分
 *
 * 打分逻辑：
 *   1. 把用户输入扫成"激活的研究维度"（如 耐盐 + GWAS）
 *   2. 对每位导师，按其字段分别扫描命中的维度
 *   3. 字段权重：研究方向 1.0 > 代表作 0.55 > 单位/头衔 0.25 > 核实备注 0.15
 *   4. 多维度叠加时按 1.0 / 0.7 / 0.5 / 0.35 递减，避免堆词刷分
 */
(function (global) {
  'use strict';

  const FIELD_WEIGHT = {
    direction: 1.0,
    papers: 0.55,
    dept: 0.25,
    honors: 0.2,
    status: 0.15
  };
  const DEGRADE = [1, 0.7, 0.5, 0.35, 0.25];
  const BASE = 10;
  const CORE_BONUS = 1.25;

  let GROUPS = [];
  let STOP = [];

  function init(synonyms, stopwords) {
    GROUPS = (synonyms || []).map(g => ({
      ...g,
      _all: Array.from(new Set([...(g.core || []), ...(g.aliases || [])]))
        .filter(Boolean)
        .map(a => a.toLowerCase())
        .sort((a, b) => b.length - a.length)
    }));
    STOP = (stopwords || []).map(s => s.toLowerCase());
  }

  /** 扫描一段文本，返回 Map<groupId, {terms:Set, coreHit:boolean}>
   *  长词优先：若某个短词的位置被更长的命中词完全覆盖，则丢弃短词，
   *  避免"泛基因组"同时激活"基因组"造成结果过度扩散。 */
  function scan(text) {
    const out = new Map();
    if (!text) return out;
    const t = String(text).toLowerCase();

    const cands = [];
    for (const g of GROUPS) {
      for (const term of g._all) {
        if (term.length < 2) continue;
        let from = 0, at;
        while ((at = t.indexOf(term, from)) !== -1) {
          cands.push({
            start: at, end: at + term.length, term,
            surface: String(text).substr(at, term.length),   // 保留原文大小写，用于展示
            g
          });
          from = at + term.length;
        }
      }
    }
    if (!cands.length) return out;

    cands.sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start);
    const taken = [];
    for (const c of cands) {
      if (taken.some(r => c.start >= r.start && c.end <= r.end)) continue;
      taken.push(c);
      let rec = out.get(c.g.id);
      if (!rec) { rec = { terms: new Set(), coreHit: false, group: c.g }; out.set(c.g.id, rec); }
      rec.terms.add(c.surface);
      if ((c.g.core || []).some(x => x.toLowerCase() === c.term)) rec.coreHit = true;
    }
    return out;
  }

  /** 用户查询 -> { groups: 激活的同义词维度, tokens: 原始关键词 }
   *  tokens 是通用兜底：任何学科的方向词（即便不在词表里）都能参与匹配，
   *  这样换一个领域导入数据后，工具照样可用。 */
  function parseQuery(query) {
    const raw = String(query || '').trim();
    if (!raw) return { groups: new Map(), tokens: [] };

    const groups = scan(raw);

    // 原始分词：按空格与常见分隔符切分，去掉停用词
    const tokens = [];
    raw.split(/[\s,，、;；/|+．.·]+/).forEach(w => {
      const t = w.trim();
      if (t.length < 2) return;
      if (STOP.includes(t.toLowerCase())) return;
      if (!tokens.includes(t)) tokens.push(t);
    });

    return { groups, tokens };
  }

  function isEmptyQuery(q) {
    return !q || (!q.groups.size && !q.tokens.length);
  }

  function indexTeacher(t) {
    if (!t._idx) {
      t._idx = {
        direction: scan(t.direction),
        papers: scan(t.papers),
        dept: scan((t.dept || '') + ' ' + (t.college || '')),
        honors: scan((t.honors || []).join(' ')),
        status: scan(t.status)
      };
    }
    return t._idx;
  }

  const DEGREE_LABEL = {
    phd: '博导', both: '博导兼硕导', msc: '硕导', cross: '横跨方向',
    uncertain: '博导资格待核实', unknown: '身份待核实'
  };

  function scoreTeacher(t, q) {
    if (isEmptyQuery(q)) return { score: 0, hits: [] };
    const idx = indexTeacher(t);
    const hits = [];

    // ---- 1) 同义词维度命中 ----
    for (const [gid, qrec] of q.groups) {
      let best = 0, bestField = null, matchedTerms = new Set();
      for (const field of Object.keys(FIELD_WEIGHT)) {
        const rec = idx[field].get(gid);
        if (!rec) continue;
        const w = FIELD_WEIGHT[field] * (rec.coreHit || qrec.coreHit ? CORE_BONUS : 1);
        if (w > best) { best = w; bestField = field; }
        rec.terms.forEach(x => matchedTerms.add(x));
      }
      if (best > 0) {
        hits.push({
          id: gid, label: qrec.group.label, field: bestField,
          fieldWeight: best, terms: Array.from(matchedTerms)
        });
      }
    }

    hits.sort((a, b) => b.fieldWeight - a.fieldWeight);
    let score = 0;
    let termCount = 0;
    hits.forEach((h, i) => {
      score += BASE * h.fieldWeight * (DEGRADE[i] !== undefined ? DEGRADE[i] : 0.2);
      termCount += h.terms.length;
    });
    score += Math.min(2, termCount * 0.25);

    // ---- 2) 原始关键词兜底（不依赖词表，适配任意学科）----
    const RAW_W = { direction: 14, papers: 7, dept: 3.5, honors: 2.5, status: 1.5 };
    const covered = new Set();
    hits.forEach(h => h.terms.forEach(x => covered.add(String(x).toLowerCase())));

    let rawCount = 0;
    for (const tok of q.tokens.slice(0, 8)) {
      const low = tok.toLowerCase();
      // 已被同义词维度覆盖的词不重复计分
      let skip = false;
      for (const c of covered) {
        if (c.includes(low) || low.includes(c)) { skip = true; break; }
      }
      if (skip) continue;

      let bestW = 0, bestField = null;
      for (const field of Object.keys(RAW_W)) {
        const rec = idx[field];
        // 直接对原文做子串判断（索引只存了同义词命中，这里需回退到原文）
        const text = field === 'honors'
          ? (t.honors || []).join(' ').toLowerCase()
          : String(t[field] || '').toLowerCase();
        if (text.includes(low) && RAW_W[field] > bestW) {
          bestW = RAW_W[field]; bestField = field;
        }
      }
      if (bestW > 0) {
        hits.push({ id: 'raw:' + tok, label: tok, field: bestField, fieldWeight: bestW, terms: [tok], raw: true });
        score += bestW;
        rawCount++;
      }
    }
    if (!hits.length) return { score: 0, hits: [] };

    // ---- 3) 语料加权 ----
    const dirText = t.direction || '';
    const riceHit = /水稻|稻属|Oryza|rice/i.test(dirText);
    const arabOnly = /拟南芥/.test(dirText) && !riceHit;
    if (riceHit) score += 3;
    if (arabOnly) score -= 6;

    if (t.tier === 'main') score += 2;
    else if (t.tier === 'note') score += 0.5;

    if ((t.honors || []).some(x => /院士/.test(x))) score += 2;
    return { score, hits };
  }

  function percent(score) {
    if (score <= 0) return 0;
    return Math.max(8, Math.min(99, Math.round((score / 35) * 100)));
  }

  /**
   * @param {Array} teachers
   * @param {string} query
   * @param {Object} filters {schools:Set, colleges:Set, degrees:Set, verifiedOnly, includeNotes, includeDoubt}
   */
  function search(teachers, query, filters) {
    const f = filters || {};
    const q = parseQuery(query);
    const empty = isEmptyQuery(q);
    const out = [];
    for (const t of teachers) {
      if (t.tier === 'note' && f.includeNotes === false) continue;
      if (t.tier === 'doubt' && !f.includeDoubt) continue;
      if (f.schools && f.schools.size && !f.schools.has(t.school)) continue;
      if (f.colleges && f.colleges.size && !f.colleges.has(t.college)) continue;
      if (f.crops && f.crops.size) {
        const tc = t.crops || [];
        if (!tc.some(c => f.crops.has(c))) continue;
      }
      if (f.degrees && f.degrees.size && !f.degrees.has(t.degree)) continue;
      if (f.verifiedOnly && !t.imported && !/官网|确认|在列/.test(t.status || '')) continue;
      const { score, hits } = scoreTeacher(t, q);
      if (!empty && score <= 0) continue;
      out.push({ t, score, hits, percent: percent(score) });
    }
    if (!empty) {
      out.sort((a, b) => b.score - a.score || (a.t.tier === 'main' ? -1 : 1) || a.t.name.localeCompare(b.t.name, 'zh'));
    } else {
      out.sort((a, b) => (a.t.tier === 'main' ? -1 : 1) - (b.t.tier === 'main' ? -1 : 1) ||
        a.t.school.localeCompare(b.t.school) || a.t.name.localeCompare(b.t.name, 'zh'));
    }
    return out;
  }

  /** 在文本中高亮命中词，返回 HTML */
  function highlight(text, hits) {
    if (!text) return '';
    if (!hits || !hits.length) return escapeHtml(text);
    const terms = [];
    hits.forEach(h => h.terms.forEach(x => terms.push(x)));
    const uniq = Array.from(new Set(terms)).sort((a, b) => b.length - a.length);
    if (!uniq.length) return escapeHtml(text);
    const safe = uniq.map(escapeRegExp);
    const re = new RegExp('(' + safe.join('|') + ')', 'gi');
    return escapeHtml(text).replace(re, '<mark>$1</mark>');
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }
  function escapeRegExp(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  global.Match = { init, search, parseQuery, highlight, DEGREE_LABEL, escapeHtml };
})(window);
