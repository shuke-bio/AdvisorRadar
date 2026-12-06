# -*- coding: utf-8 -*-
"""中国农业科学院 研究生导师库采集器

接口：POST http://caas.teacher.360eol.com/teacher/ajax/searchTeacher
      data: page / limit / keyword（keyword 必传，可为空）
全库约 1659 人，覆盖作科所、水稻所、生物所、深圳基因组所、南繁院等。

注意：mentorType 字段与「博导/硕导」身份并不严格对应（历史数据坑），
      因此这里一律输出 degree=unknown，由人工在报告里按官网博导名录复核。
"""
import sys
import os
import time
import re

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import netclient as h
import base

API = 'http://caas.teacher.360eol.com/teacher/ajax/searchTeacher'
PAGE_SIZE = 200
MAX_PAGES = 20


def fetch(verbose=True):
    rows, page, total = [], 1, None
    while page <= MAX_PAGES:
        st, js = h.get_json(API, {'page': page, 'limit': PAGE_SIZE, 'keyword': ''}, timeout=40)
        if not js or 'data' not in js:
            if verbose:
                print(f'  第 {page} 页失败（HTTP {st}），停止')
            break
        if total is None:
            total = js.get('count') or 0
            if verbose:
                print(f'  导师库共 {total} 人，每页 {PAGE_SIZE}，预计 {-(-total // PAGE_SIZE)} 页')
        batch = js.get('data') or []
        rows.extend(batch)
        if verbose:
            print(f'  第 {page} 页 +{len(batch)}（累计 {len(rows)}）')
        if len(batch) < PAGE_SIZE or len(rows) >= total:
            break
        page += 1
        time.sleep(0.5)
    return rows, total


def normalize(rows):
    """说明：导师库的 researchDirection 是学科分类（如"02植物分子生物学与基因工程"），
    并不能区分研究对象是水稻还是玉米，因此这里不做方向过滤，
    只按单位归集全量名单，方向由前端库里的官网原文承担。"""
    out = []
    for r in rows:
        school = base.school_of(r.get('collegeName'))
        if not school:
            continue
        out.append({
            'name': (r.get('name') or '').strip(),
            'school': school,
            'college': (r.get('collegeName') or '').strip(),
            'title': (r.get('technicalTitle') or '').strip(),
            'degree': 'unknown',
            'direction': (r.get('researchDirection') or '').strip(),
            'mentorType': r.get('mentorType'),
            'email': r.get('email') or '',
            'url': '',
        })
    return out


def run(apply=False):
    print('== 采集：中国农科院导师库 ==')
    rows, total = fetch()
    recs = normalize(rows)
    print(f'  全库 {len(rows)} 条 → 目标单位（作科所/水稻所/基因组所/南繁院）{len(recs)} 条')

    data = base.load_source()
    schools = {'ICS', 'CNRRI', 'AGIS', 'NFY'}
    added, missing, changed = base.diff(data['teachers'], recs, schools)

    # 学科粗筛：导师库的 direction 是学科分类，可据此把明显不相干的人挪出重点
    OFF = re.compile(r'栽培|耕作|植保|病理|昆虫|农药|土壤|肥料|食品|加工|兽医|农机|遥感|区划|油料|茶叶|棉花|蔬菜|花卉|畜牧|草原|信息')
    ON = re.compile(r'遗传|育种|分子|基因|生物技术|种质|基因组|生物信息|发育|生理')
    focus, off = [], []
    for r in added:
        d = r.get('direction') or ''
        (off if (OFF.search(d) and not ON.search(d)) else focus).append(r)

    print(f'  新增候选 {len(added)}（方向可能相关 {len(focus)} / 明显其他作物或栽培线 {len(off)}）'
          f' / 数据源未收录 {len(missing)} / 方向描述变化 {len(changed)}')

    path = base.write_report('中国农科院导师库（仅核对人员名单，方向字段不可用于筛选）',
                             focus, missing, changed, len(recs), API,
                             extra_note=f'另有 {len(off)} 人学科方向明显不相关，已省略。'
                                        '注意：导师库的"研究方向"是学科分类，无法区分水稻/玉米/小麦，'
                                        '方向上请以本工具库里的官网原文为准。')
    print(f'  报告已生成：{path}')

    if apply:
        n = base.apply_changes(data, added, changed)
        base.save_source(data)
        print(f'  已合并 {n} 条到 data/source.json —— 请运行 python scripts/build_data.py 重新编译')
    else:
        print('  未写入（加 --apply 才合并）。建议先看报告。')
    return len(recs)


if __name__ == '__main__':
    run('--apply' in sys.argv)
