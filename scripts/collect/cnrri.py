# -*- coding: utf-8 -*-
"""中国水稻研究所 师资名录采集器

页面：http://cnrri.caas.cn/yjspy/szll/index.htm
结构：两张表，分别是博导名录与硕导名录；姓名嵌在 <a><span>姓名</span></a> 中，
      正则必须兼容 span 内层（历史坑）。
"""
import sys
import os
import re

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import netclient as h
import base

URL = 'http://cnrri.caas.cn/yjspy/szll/index.htm'


def clean_name(s):
    s = re.sub(r'<[^>]+>', '', s)
    s = s.replace('&nbsp;', '').replace('\u3000', '').replace(' ', '')
    s = s.strip('　 \t\r\n')
    return s if re.fullmatch(r'[\u4e00-\u9fa5·]{2,4}', s) else ''


def parse(html):
    tables = re.findall(r'<table[\s\S]*?</table>', html, re.I)
    result = []
    for idx, tb in enumerate(tables):
        names = []
        for cell in re.findall(r'<td[\s\S]*?</td>', tb, re.I):
            for a in re.findall(r'<a[^>]*>([\s\S]*?)</a>', cell, re.I):
                n = clean_name(a)
                if n and n not in names:
                    names.append(n)
        result.append(names)
    return result


def fetch(verbose=True):
    st, html = h.request(URL, timeout=40)
    if st != 200:
        raise RuntimeError(f'HTTP {st}')
    groups = parse(html)
    if verbose:
        for i, g in enumerate(groups):
            print(f'  表{i}：{len(g)} 人 —— {"、".join(g[:6])}…')
    return groups


def normalize(groups):
    """按页面顺序：表0 视为博导名录，表1 视为硕导名录。
    两表都出现的人按博导处理。调用方需自行抽查确认表序是否变化。"""
    phd = groups[0] if len(groups) > 0 else []
    msc = groups[1] if len(groups) > 1 else []
    out = []
    for n in phd:
        out.append({'name': n, 'school': 'CNRRI', 'college': '中国水稻研究所',
                    'title': '', 'degree': 'phd', 'direction': '', 'url': URL})
    for n in msc:
        if n in phd:
            continue
        out.append({'name': n, 'school': 'CNRRI', 'college': '中国水稻研究所',
                    'title': '', 'degree': 'msc', 'direction': '', 'url': URL})
    return out


def run(apply=False):
    print('== 采集：中国水稻研究所 师资名录 ==')
    groups = fetch()
    recs = normalize(groups)
    data = base.load_source()

    schools = {'CNRRI'}
    added, missing, changed = base.diff(data['teachers'], recs, schools)

    # 标注：新增博导里，哪些此前在"存疑名单"出现过 —— 提示重点核对，不等于自动转正
    note_map = {}
    doubts = data.get('doubts') or []
    for r in added:
        if r['degree'] not in ('phd', 'both'):
            continue
        for d in doubts:
            if d['school'] == 'CNRRI' and r['name'] in (d.get('name_raw') or ''):
                note_map[r['name']] = '曾在存疑名单，需核对方向归属'
                break

    print(f'  名录合计 {len(recs)} 人 → 新增候选 {len(added)} / 可能消失 {len(missing)}')
    if note_map:
        print(f'  其中 {len(note_map)} 人曾在存疑名单：{"、".join(note_map)}（需核对方向归属）')

    path = base.write_report('中国水稻研究所 师资名录', added, missing, changed,
                             len(recs), URL, note_map=note_map)
    print(f'  报告已生成：{path}')

    if apply:
        n = base.apply_changes(data, added, changed)
        base.save_source(data)
        print(f'  已合并 {n} 条 —— 请运行 python scripts/build_data.py 重新编译')
    else:
        print('  未写入（加 --apply 才合并）')
    return len(recs)


if __name__ == '__main__':
    run('--apply' in sys.argv)
