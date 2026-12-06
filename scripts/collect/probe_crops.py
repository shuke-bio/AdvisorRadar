# -*- coding: utf-8 -*-
import sys, os, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
import netclient as h

for url in ['https://cpst.hzau.edu.cn/info/1015/1657.htm',
            'https://cpst.hzau.edu.cn/info/1015/1661.htm']:
    st, txt = h.request(url, timeout=35)
    print(f'\n===== {url} HTTP {st} {len(txt)} =====')
    if st != 200: continue
    body = re.sub(r'<script[\s\S]*?</script>', '', txt, flags=re.I)
    body = re.sub(r'<style[\s\S]*?</style>', '', body, flags=re.I)
    body = re.sub(r'<[^>]+>', '\n', body)
    lines = [re.sub(r'\s+', ' ', l).strip() for l in body.split('\n')]
    lines = [l for l in lines if l and len(l) > 1]
    # 打印含关键词的行
    for i, l in enumerate(lines):
        if any(k in l for k in ['研究方向', '研究领域', '主要从事', '作物', '油菜', '棉花', '水稻', '玉米', '小麦', '大豆']):
            print(f'  [{i}] {l[:160]}')
            if i + 1 < len(lines):
                print(f'       → {lines[i+1][:160]}')
