# -*- coding: utf-8 -*-
"""把 data/source.json 编译成 js/data.js（浏览器可直接双击加载）

用法：
    python scripts/build_data.py
"""
import json, os, sys, io
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'data', 'source.json')
DST = os.path.join(ROOT, 'js', 'data.js')

with open(SRC, encoding='utf-8') as f:
    data = json.load(f)

# 兜底补齐字段，保证前端拿到稳定结构
school_map = {s['code']: s for s in data['meta']['schools']}
for t in data['teachers']:
    t.setdefault('college', '')
    t.setdefault('dept', '')
    t.setdefault('title', '')
    t.setdefault('honors', [])
    t.setdefault('papers', '')
    t.setdefault('status', '')
    t.setdefault('url', '')
    t.setdefault('tier', 'main')
    t.setdefault('collegeGuessed', False)
    s = school_map.get(t['school'])
    t['schoolName'] = s['name'] if s else t['school']

payload = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
out = (
    '/* 自动生成，请勿手工编辑。数据源：data/source.json\n'
    '   重新生成：python scripts/build_data.py */\n'
    'window.ADVISOR_DATA = ' + payload + ';\n'
)
with open(DST, 'w', encoding='utf-8') as f:
    f.write(out)

print(f'已生成 {DST}')
print(f'  导师 {len(data["teachers"])} 条 / 存疑 {len(data["doubts"])} 条 / 院校 {len(data["meta"]["schools"])} 所')
print(f'  文件大小 {os.path.getsize(DST)/1024:.1f} KB')
