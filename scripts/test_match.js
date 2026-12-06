/* 匹配引擎冒烟测试：node scripts/test_match.js */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const sandbox = { window: {}, console, document: { querySelector: () => null } };
sandbox.window.window = sandbox.window;
vm.createContext(sandbox);

for (const f of ['js/synonyms.js', 'js/data.js', 'js/match.js']) {
  const code = fs.readFileSync(path.join(root, f), 'utf8');
  vm.runInContext(code, sandbox, { filename: f });
}

const W = sandbox.window;
const DATA = W.ADVISOR_DATA;
const SCHOOLS = {};
DATA.meta.schools.forEach(s => SCHOOLS[s.code] = s);

W.Match.init(W.SYNONYMS, W.STOPWORDS);

function run(q, opts = {}) {
  const rows = W.Match.search(DATA.teachers, q, Object.assign({
    includeNotes: true, includeDoubt: false
  }, opts));
  console.log('\n================ 查询:', JSON.stringify(q), '→', rows.length, '条');
  rows.slice(0, 6).forEach((r, i) => {
    const t = r.t;
    const hits = r.hits.map(h => h.label).join(' / ');
    console.log(`  ${i + 1}. ${String(r.percent).padStart(3)}分 ${t.name}（${t.title || '-'}·${W.Match.DEGREE_LABEL[t.degree]}）`
      + ` ${SCHOOLS[t.school].name}/${t.college}`);
    console.log(`      命中: ${hits || '—'}`);
    console.log(`      方向: ${(t.direction || '').slice(0, 78)}`);
  });
  return rows;
}

run('耐盐 萌发');
run('耐盐 GWAS');
run('基因编辑');
run('杂种优势');
run('种质资源 泛基因组');
run('单细胞');
run('');
run('水稻 耐盐', { includeNotes: false });

// 校验：空查询应返回全部
const all = W.Match.search(DATA.teachers, '', { includeNotes: true, includeDoubt: false });
console.log('\n全部条目:', all.length, '（期望 158）');
const withNotesOff = W.Match.search(DATA.teachers, '', { includeNotes: false, includeDoubt: false });
console.log('关闭附注层:', withNotesOff.length, '（期望 128）');
