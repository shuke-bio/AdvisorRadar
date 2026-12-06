/* 通用性测试：模拟非作物领域数据，验证词表外方向词也能匹配 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const sandbox = { window: {}, console };
sandbox.window.window = sandbox.window;
vm.createContext(sandbox);
for (const f of ['js/synonyms.js', 'js/data.js', 'js/match.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), sandbox, { filename: f });
}
const W = sandbox.window;
W.Match.init(W.SYNONYMS, W.STOPWORDS);

// 虚构数据：三个完全不同的学科
const fake = [
  { id: 'x1', name: '张一', school: '示例大学', college: '计算机学院', title: '教授', honors: [],
    degree: 'phd', direction: '机器学习、图神经网络、大规模推荐系统', papers: 'NeurIPS 2024', status: '用户导入', tier: 'main' },
  { id: 'x2', name: '李二', school: '示例大学', college: '医学院', title: '研究员', honors: [],
    degree: 'phd', direction: '临床流行病学、队列研究、生物统计', papers: 'Lancet 2023', status: '用户导入', tier: 'main' },
  { id: 'x3', name: '王三', school: '另一大学', college: '经济学院', title: '副教授', honors: [],
    degree: 'msc', direction: '产业经济学、数字经济、平台竞争', papers: '', status: '用户导入', tier: 'main' },
  { id: 'x4', name: '赵四', school: '另一大学', college: '材料学院', title: '教授', honors: [],
    degree: 'phd', direction: '钙钛矿太阳能电池、薄膜器件', papers: '', status: '用户导入', tier: 'main' }
];

const cases = ['机器学习', '图神经网络 推荐系统', '临床流行病学', '数字经济', '钙钛矿 薄膜', '量子计算'];
let pass = 0;
for (const q of cases) {
  const rows = W.Match.search(fake, q, {});
  const names = rows.map(r => `${r.t.name}(${r.percent})`).join(' ');
  console.log(`查询「${q}」→ ${rows.length} 条：${names || '无'}`);
  if (rows.length > 0) pass++;
}
console.log(`\n${pass}/${cases.length} 个查询有结果（"量子计算" 预期无结果，因为数据里没有该方向）`);

// 无命中时应返回空，而不是全部
const none = W.Match.search(fake, '量子计算', {});
console.log('无命中查询返回条数:', none.length, '（应为 0）');
