# -*- coding: utf-8 -*-
"""采集器通用能力：读取事实源、差异比对、生成审核报告、安全合并。

设计原则（重要）：
  · 采集器只负责"发现变化"，不自动删人、不自动改职称 —— 一切合并前必须人工看报告
  · 任何一次抓取都可能因改版/分页失败而漏人，"库里有、抓不到"只列为待核查，不视为离职
"""
import json
import os
import re
import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SOURCE = os.path.join(ROOT, 'data', 'source.json')
REPORT_DIR = os.path.join(ROOT, 'build')

SCHOOL_KEYWORDS = {
    'ICS': ['作物科学'],
    'CNRRI': ['水稻研究所', '水稻所'],
    'AGIS': ['基因组'],
    'NFY': ['南繁'],
}


def load_source():
    with open(SOURCE, encoding='utf-8') as f:
        return json.load(f)


def save_source(data):
    data['meta']['generatedAt'] = datetime.date.today().isoformat()
    with open(SOURCE, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)


def norm(s):
    """归一化文本，用于比较方向是否真的变了"""
    if not s:
        return ''
    s = re.sub(r'[\s\u3000]+', '', s)
    s = re.sub(r'[（(][^）)]*官网[^）)]*[）)]', '', s)
    s = re.sub(r'[，,；;。、]+', '', s)
    return s


def school_of(college_name):
    for code, kws in SCHOOL_KEYWORDS.items():
        if any(k in (college_name or '') for k in kws):
            return code
    return None


def diff(existing_teachers, fetched, schools):
    """返回 (新增, 可能消失, 有变化)。只比对指定 school 集合内的记录。"""
    ex = {(t['school'], t['name']): t
          for t in existing_teachers
          if t.get('school') in schools and t.get('tier') == 'main'}
    fe = {(r['school'], r['name']): r for r in fetched
          if r.get('school') in schools and re.fullmatch(r'[\u4e00-\u9fa5·]{2,4}', r.get('name') or '')}

    added = [fe[k] for k in fe if k not in ex]
    missing = [ex[k] for k in ex if k not in fe]

    changed = []
    for k in fe.keys() & ex.keys():
        a, b = ex[k], fe[k]
        old, new = norm(a.get('direction')), norm(b.get('direction'))
        if old and new and old != new:
            changed.append({'name': a['name'], 'school': a['school'],
                            'old': a.get('direction'), 'new': b.get('direction'),
                            'old_degree': a.get('degree'), 'new_degree': b.get('degree')})

    return added, missing, changed


def write_report(title, added, missing, changed, fetched_count, source_url, note_map=None, extra_note=None):
    """note_map: {姓名: 备注}，用于标注"原存疑名单现已确认"等。"""
    note_map = note_map or {}
    os.makedirs(REPORT_DIR, exist_ok=True)
    stamp = datetime.datetime.now().strftime('%Y%m%d_%H%M')
    slug = re.sub(r'[^\w]+', '_', title.split('（')[0])[:24]
    path = os.path.join(REPORT_DIR, f'collect_{slug}_{stamp}.md')

    lines = [f'# 采集报告 · {title}', '',
             f'- 采集时间：{datetime.datetime.now():%Y-%m-%d %H:%M}',
             f'- 数据源：{source_url}',
             f'- 抓取到符合条件的记录：**{fetched_count}** 条',
             '', '> 报告只用于人工审核。确认无误后运行 `--apply` 才会写入数据。',]
    if extra_note:
        lines.append(f'> {extra_note}')
    lines.append('')

    phd = [r for r in added if r.get('degree') in ('phd', 'both')]
    other = [r for r in added if r.get('degree') not in ('phd', 'both')]

    def table(rows):
        out = ['| 姓名 | 单位 | 职称 | 方向 | 备注 |', '|---|---|---|---|---|']
        for r in rows[:100]:
            note = note_map.get(r['name'], '')
            out.append(f"| {r['name']} | {r.get('college','')} | {r.get('title','')} | "
                       f"{(r.get('direction') or '')[:56]} | {note} |")
        return out

    lines.append(f'## 博导名录新增（{len(phd)}）—— 重点看这一段')
    lines.extend(table(phd) if phd else ['无'])
    lines.append('')

    lines.append(f'## 硕导 / 其他新增（{len(other)}）—— 参考，方向需自行核对')
    if other:
        lines.append(f'共 {len(other)} 人：' + '、'.join(r['name'] for r in other[:120])
                     + ('…' if len(other) > 120 else ''))
        lines.append('')
        lines.append('> 名录页通常不含研究方向，这批人是否属于你的目标方向，需打开个人页确认。')
    else:
        lines.append('无')
    lines.append('')

    lines.append(f'## 本次数据源未收录（{len(missing)}）—— 不等于离职')
    if missing:
        lines.append('')
        lines.append('> 导师库多为自愿注册，官网名录也可能改版分页；这一节只表示"这次没抓到"，请点开官网核实后再决定是否调整。')
        lines.append('')
        lines.append('| 姓名 | 单位 | 职称 | 现库方向 |')
        lines.append('|---|---|---|---|')
        for t in missing[:80]:
            lines.append(f"| {t['name']} | {t.get('college','')} | {t.get('title','')} | "
                         f"{(t.get('direction') or '')[:50]} |")
    else:
        lines.append('无')
    lines.append('')

    lines.append(f'## 方向表述有变化（{len(changed)}）')
    if changed:
        lines.append('| 姓名 | 原方向 | 新方向 |')
        lines.append('|---|---|---|')
        for c in changed[:60]:
            lines.append(f"| {c['name']} | {c['old'][:60]} | {c['new'][:60]} |")
    else:
        lines.append('无')
    lines.append('')

    with open(path, 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines))
    return path


def apply_changes(data, added, changed):
    """安全合并：只补充新人的方向信息、更新已有人的方向，不删除任何人。"""
    idx = {(t['school'], t['name']): t for t in data['teachers'] if t.get('tier') == 'main'}
    touched = 0
    for r in added:
        key = (r['school'], r['name'])
        if key in idx:
            continue
        data['teachers'].append({
            'name': r['name'], 'school': r['school'], 'college': r.get('college', ''),
            'collegeGuessed': True, 'dept': r.get('college', ''),
            'title': r.get('title', ''), 'honors': [], 'degree': r.get('degree', 'unknown'),
            'direction': r.get('direction', ''), 'papers': '',
            'status': f"自动采集 {datetime.date.today()}（待官网复核）",
            'tier': 'main', 'url': r.get('url', ''), 'id': '',
        })
        touched += 1
    for c in changed:
        key = (c['school'], c['name'])
        if key in idx:
            idx[key]['direction'] = c['new']
            touched += 1
    return touched
