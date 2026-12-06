# -*- coding: utf-8 -*-
"""华中农业大学 植物科学技术学院 教师名录采集器

来源：https://cpst.hzau.edu.cn/szdw/jsml.htm（123 位教师）
逐人抓个人页，提取「研究方向」原文与所属作物。

覆盖作物：油菜、棉花、玉米、水稻、小麦、马铃薯等。
"""
import sys
import os
import re
import time
import json

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
import netclient as h

LIST = 'https://cpst.hzau.edu.cn/szdw/jsml.htm'
BASE = 'https://cpst.hzau.edu.cn/'

CROPS = ['水稻', '玉米', '小麦', '大麦', '麦类', '大豆', '油菜', '棉花', '马铃薯', '甘薯',
         '高粱', '谷子', '拟南芥', '花生', '芝麻', '烟草', '蔬菜', '果树']
# 归并写法差异，避免"麦类"与"小麦"被当成两种作物
CROP_ALIAS = {'麦类': '小麦', '大麦': '大麦', '稻': '水稻'}


def looks_like_direction(s):
    if not s or not (6 <= len(s) <= 160):
        return False
    if re.search(r'\d{4}年|获.{0,6}奖|毕业|学位|出生于', s):
        return False
    return bool(re.search(r'研究|育种|遗传|基因|机制|改良|克隆|调控|组学|抗性|发育', s))


def get_person_links():
    st, txt = h.request(LIST, timeout=40)
    if st != 200:
        raise RuntimeError(f'名录页 HTTP {st}')
    links = re.findall(r'<a[^>]+href="([^"]*info/\d+/\d+\.htm)"[^>]*>([\s\S]{0,40}?)</a>', txt)
    out, seen = [], set()
    for u, t in links:
        nm = re.sub(r'<[^>]+>|\s|&nbsp;', '', t)
        if not re.fullmatch(r'[\u4e00-\u9fa5·]{2,4}', nm):
            continue
        if nm in seen:
            continue
        seen.add(nm)
        out.append((nm, u if u.startswith('http') else BASE + u.lstrip('./')))
    return out


def text_of(html):
    s = re.sub(r'<script[\s\S]*?</script>', '', html, flags=re.I)
    s = re.sub(r'<style[\s\S]*?</style>', '', s, flags=re.I)
    s = re.sub(r'<[^>]+>', '\n', s)
    lines = [re.sub(r'[\s\u3000]+', ' ', l).strip() for l in s.split('\n')]
    return [l for l in lines if l]


def parse_person(name, html):
    lines = text_of(html)
    joined = '\n'.join(lines)

    # 职称：优先「职称：」字段，否则取页面头部首次出现的职称词
    head = joined[:1600]
    m = re.search(r'职\s*称\s*[:：]?\s*(副教授|副研究员|教授|研究员|讲师)', head)
    if not m:
        m = re.search(r'(副教授|副研究员|教授|研究员|讲师)', head)
    title = m.group(1) if m else ''

    # 研究方向：优先「研究方向」字段；其次「主要研究领域」
    direction = ''
    FIELD_RE = re.compile(r'^(?:主要)?(?:研究)?(?:方向|领域|方向与领域)\s*[:：]?\s*(.*)$')

    def clean(s):
        return re.sub(r'^[:：;；,，、\s]+', '', s or '').strip()

    for i, l in enumerate(lines):
        mm = FIELD_RE.match(l)
        if not mm:
            continue
        rest = clean(mm.group(1))
        if looks_like_direction(rest):
            # 同一行就有内容，追加一行补充
            nxt = clean(lines[i + 1]) if i + 1 < len(lines) else ''
            direction = rest + ('；' + nxt if looks_like_direction(nxt) and nxt not in rest else '')
        else:
            # 标题行，内容在下一两行
            buf = []
            for nxt in lines[i + 1:i + 3]:
                nxt = clean(nxt)
                if not looks_like_direction(nxt):
                    break
                buf.append(nxt)
            direction = '；'.join(buf)
        break

    # 兜底：正文里同时含作物与研究方向动词的句子
    if not looks_like_direction(direction):
        cands = []
        for s in re.split(r'[。；\n]', joined):
            s = re.sub(r'\s+', ' ', s).strip()
            if looks_like_direction(s) and any(c in s for c in CROPS):
                cands.append(s)
        direction = '；'.join(cands[:2])

    direction = clean(direction)

    # 作物标签：只在方向文本里取，并把写法归并
    cnt = {}
    for c in CROPS:
        n = direction.count(c)
        if n:
            key = CROP_ALIAS.get(c, c)
            cnt[key] = cnt.get(key, 0) + n
    crops = [c for c, n in sorted(cnt.items(), key=lambda x: -x[1])][:2]

    degree = 'unknown'
    if re.search(r'博士生导师|博导', joined):
        degree = 'phd'
    if re.search(r'硕士生导师|硕导', joined):
        degree = 'both' if degree == 'phd' else 'msc'

    return {
        'name': name,
        'school': 'HZAU',
        'college': '植物科学技术学院',
        'dept': '植物科学技术学院',
        'title': title,
        'honors': [],
        'degree': degree,
        'direction': direction[:300],
        'papers': '',
        'crops': crops,
        'status': '官网教师名录+个人页采集（方向为页面原文）',
        'tier': 'main',
        'url': '',
        'collegeGuessed': False,
    }


def is_crop_researcher(rec):
    """只保留与作物研究相关的人：方向里要出现作物，或有明确的作物育种/遗传表述。"""
    d = rec.get('direction') or ''
    if any(c in d for c in CROPS):
        return True
    return bool(re.search(r'作物|育种|种质|农艺性状|遗传改良|分子育种', d))


def fetch(limit=None, verbose=True, resume_from=None):
    links = get_person_links()
    done_names, out = set(), []
    if resume_from and os.path.exists(resume_from):
        with open(resume_from, encoding='utf-8') as f:
            prev = json.load(f).get('records', [])
        out = prev
        done_names = {r['name'] for r in prev}
        if verbose:
            print(f'  续抓：已有 {len(done_names)} 人，仅补齐缺失')

    todo = [(n, u) for n, u in links if n not in done_names]
    if verbose:
        print(f'  名录 {len(links)} 人，本次待抓 {len(todo)} 人（约 {len(todo)*1.5/60:.1f} 分钟）')
    if limit:
        todo = todo[:limit]

    for i, (nm, url) in enumerate(todo, 1):
        for attempt in range(3):
            try:
                st, html = h.request(url, timeout=30, retries=1)
                if st != 200:
                    if verbose:
                        print(f'    [{i}/{len(todo)}] {nm} HTTP {st}')
                    break
                rec = parse_person(nm, html)
                if is_crop_researcher(rec) and looks_like_direction(rec['direction']):
                    rec['sourceUrl'] = url
                    out.append(rec)
                if verbose and i % 10 == 0:
                    print(f'    [{i}/{len(todo)}] 累计 {len(out)} 人，最新：{nm}')
                break
            except Exception as e:
                if attempt < 2:
                    time.sleep(4 + attempt * 3)   # 被限速时退让
                    continue
                if verbose:
                    print(f'    [{i}/{len(todo)}] {nm} 放弃 {type(e).__name__}')
        time.sleep(1.6)
    return out


def run(limit=None, resume=False):
    print('== 采集：华中农业大学 植物科学技术学院 ==')
    out_path = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(
        os.path.abspath(__file__)))), 'data', 'hzau_faculty.json')
    recs = fetch(limit, resume_from=out_path if resume else None)
    print(f'  成功 {len(recs)} 人')
    from collections import Counter
    cc = Counter()
    for r in recs:
        for c in r['crops']:
            cc[c] += 1
    print('  作物分布:', dict(cc.most_common(10)))
    no_dir = sum(1 for r in recs if not r['direction'])
    print(f'  缺研究方向: {no_dir} 人')

    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump({'source': LIST, 'fetchedAt': time.strftime('%Y-%m-%d'),
                   'records': recs}, f, ensure_ascii=False, indent=1)
    print(f'  已保存 {out_path}')
    return recs


if __name__ == '__main__':
    lim = int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else None
    run(lim, resume='--resume' in sys.argv)
