# -*- coding: utf-8 -*-
import sys, os, re, json
from collections import Counter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
import netclient as h

URL = 'http://caas.teacher.360eol.com/teacher/ajax/searchTeacher'
rows = []
for page in range(1, 10):
    st, js = h.get_json(URL, {'page': page, 'limit': 200, 'keyword': ''}, timeout=40)
    if not js:
        break
    rows += js.get('data') or []
print('总数', len(rows))

print('\ncollegeName 分布 top15:')
for k, v in Counter(r.get('collegeName') for r in rows).most_common(15):
    print(f'  {k!r}: {v}')

print('\n目标单位的人数字段非空率:')
target = [r for r in rows if any(k in (r.get('collegeName') or '')
          for k in ['作物科学', '水稻', '基因组', '南繁', '生物技术'])]
print('  目标单位人数:', len(target))
for f in ['researchDirection', 'specialtyString', 'keyWord', 'personalIntro', 'technicalTitle']:
    n = sum(1 for r in target if (r.get(f) or '').strip())
    print(f'  {f}: {n}/{len(target)} 非空')

print('\n水稻命中的字段统计:')
def hit(r):
    blob = ' '.join([r.get(f) or '' for f in ['researchDirection', 'specialtyString', 'keyWord', 'personalIntro']])
    return bool(re.search(r'稻|Oryza|rice', blob, re.I))
print('  ', sum(1 for r in target if hit(r)), '/', len(target))

print('\n样本（目标单位中水稻命中）:')
for r in [x for x in target if hit(x)][:6]:
    print(f"  {r.get('name')} | {r.get('collegeName')} | {r.get('technicalTitle')} | "
          f"{(r.get('researchDirection') or '')[:60]}")
