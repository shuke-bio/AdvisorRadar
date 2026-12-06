# -*- coding: utf-8 -*-
"""把采集到的外部名单合并进 data/source.json，并给所有记录补 crops 字段

用法：python scripts/merge_extra.py
可重复执行（按 学校+姓名 去重，已核实的原记录优先，只补充作物标签与来源链接）。
"""
import os
import re
import json
import glob
import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCE = os.path.join(ROOT, 'data', 'source.json')

CROPS = ['水稻', '玉米', '小麦', '大麦', '麦类', '大豆', '油菜', '棉花', '马铃薯', '甘薯',
         '高粱', '谷子', '拟南芥', '花生', '芝麻', '烟草', '蔬菜', '果树', '甘蔗', '燕麦', '荞麦']
ALIAS = {'麦类': '小麦'}


def extract_crops(text):
    if not text:
        return []
    cnt = {}
    for c in CROPS:
        n = text.count(c)
        if n:
            key = ALIAS.get(c, c)
            cnt[key] = cnt.get(key, 0) + n
    return [c for c, _ in sorted(cnt.items(), key=lambda x: -x[1])][:3]


def main():
    with open(SOURCE, encoding='utf-8') as f:
        data = json.load(f)

    idx = {(t.get('school'), t.get('name')): t for t in data['teachers']}
    added, merged = 0, 0

    for path in glob.glob(os.path.join(ROOT, 'data', '*_faculty.json')):
        with open(path, encoding='utf-8') as f:
            blob = json.load(f)
        for r in blob.get('records', []):
            key = (r.get('school'), r.get('name'))
            if not r.get('name'):
                continue
            if key in idx:
                t = idx[key]
                t.setdefault('crops', [])
                for c in r.get('crops', []):
                    if c not in t['crops']:
                        t['crops'].append(c)
                if r.get('sourceUrl'):
                    t.setdefault('sourceUrl', r['sourceUrl'])
                merged += 1
            else:
                r = dict(r)
                r['id'] = ''
                r.setdefault('crops', extract_crops(r.get('direction', '')))
                data['teachers'].append(r)
                idx[key] = r
                added += 1

    # 全量补齐 crops（内置记录原本没有这个字段）
    for t in data['teachers']:
        if not t.get('crops'):
            t['crops'] = extract_crops(t.get('direction', ''))

    data['meta']['generatedAt'] = datetime.date.today().isoformat()
    data['meta']['cropField'] = 'crops：该导师的主要研究对象作物（据官网方向原文提取）'

    with open(SOURCE, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)

    from collections import Counter
    cc = Counter()
    for t in data['teachers']:
        for c in t.get('crops', []):
            cc[c] += 1
    print(f'新增 {added} 人，合并补充 {merged} 人，合计 {len(data["teachers"])} 条')
    print('作物分布:', dict(cc.most_common(12)))
    none = sum(1 for t in data['teachers'] if not t.get('crops'))
    print('未标注作物:', none)


if __name__ == '__main__':
    main()
