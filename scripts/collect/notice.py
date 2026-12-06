# -*- coding: utf-8 -*-
"""招生公告采集器：抓各校研究生院招生公告列表

来源沿用已有探测脚本的 5 个入口。输出 js/notices.js 供前端展示。
"""
import sys
import os
import re
import json
import time
import datetime

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
import netclient as h

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT_JSON = os.path.join(ROOT, 'data', 'notices.json')
OUT_JS = os.path.join(ROOT, 'js', 'notices.js')

TARGETS = [
    ('浙江大学', '研究生招生网', 'http://www.grs.zju.edu.cn/yjszs/'),
    ('中国农业大学', '研究生招生', 'https://yz.cau.edu.cn/col/col41740/index.html'),
    ('华中农业大学', '研究生招生', 'https://yjs.hzau.edu.cn/zsgz.htm'),
    ('南京农业大学', '博士招生通知', 'https://zsgz.njau.edu.cn/zsxx/bszs/bszxtt.htm'),
    ('华南农业大学', '博士招生', 'https://yzb.scau.edu.cn/2137/list.htm'),
    ('中国农业科学院', '研究生院', 'http://gs.caas.cn/'),
]

# 只要带这些词的公告才算招生相关
KEYWORDS = ['招生', '博士', '硕士', '简章', '目录', '申请', '考核', '复试', '录取', '推免', '报名']


def clean(s):
    s = re.sub(r'<[^>]+>', '', s)
    s = s.replace('&nbsp;', ' ').replace('&amp;', '&')
    s = re.sub(r'\s+', ' ', s).strip()
    # 去掉列表前的日期前缀与项目符号，日期单独提取
    s = re.sub(r'^[\[\(【]?\s*\d{4}[-/年]\d{1,2}[-/月]\d{1,2}日?\s*[\]\)】]?\s*[•·\-—]?\s*', '', s)
    return s.strip()


def pick_date(s):
    m = re.search(r'(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})', s)
    if not m:
        return ''
    return f'{m.group(1)}-{int(m.group(2)):02d}-{int(m.group(3)):02d}'


def parse_links(html):
    items = []
    for m in re.finditer(r'<a[^>]+href="([^"]+)"[^>]*>([\s\S]{0,120}?)</a>', html):
        href, raw = m.group(1), clean(m.group(2))
        if not raw or len(raw) < 8 or len(raw) > 90:
            continue
        if not any(k in raw for k in KEYWORDS):
            continue
        if href.startswith('#') or href.startswith('javascript'):
            continue
        items.append((raw, href, pick_date(m.group(2))))
    return items


def abs_url(base, href):
    if href.startswith('http'):
        return href
    if href.startswith('//'):
        return 'http:' + href
    if href.startswith('/'):
        m = re.match(r'(https?://[^/]+)', base)
        return (m.group(1) if m else base) + href
    return base.rstrip('/') + '/' + href.lstrip('./')


def load_previous():
    if not os.path.exists(OUT_JSON):
        return {}
    try:
        with open(OUT_JSON, encoding='utf-8') as f:
            prev = json.load(f)
        return {it.get('url'): it for it in prev.get('items', []) if it.get('url')}
    except Exception:
        return {}


def run():
    print('== 采集：招生公告 ==')
    prev = load_previous()
    first_run = not prev
    today = datetime.date.today().isoformat()

    out = []
    for school, channel, url in TARGETS:
        try:
            st, html = h.request(url, timeout=30, retries=2)
            if st != 200:
                print(f'  [FAIL] {school} HTTP {st}')
                continue
            items = parse_links(html)[:8]
            seen = set()
            uniq = []
            for t, href, date in items:
                if t in seen:
                    continue
                seen.add(t)
                uniq.append({'title': t, 'url': abs_url(url, href), 'date': date})
            for it in uniq:
                it['school'] = school
                it['channel'] = channel
            out.extend(uniq)
            print(f'  [OK] {school} {len(uniq)} 条')
        except Exception as e:
            print(f'  [ERR] {school} {type(e).__name__}: {str(e)[:60]}')
        time.sleep(0.8)

    # 变化检测：与上一次快照比对
    new_items = []
    for it in out:
        old = prev.get(it['url'])
        it['isNew'] = (not first_run) and (old is None)
        it['firstSeen'] = (old or {}).get('firstSeen') or today
        if it['isNew']:
            new_items.append(it)

    payload = {
        'fetchedAt': datetime.datetime.now().strftime('%Y-%m-%d %H:%M'),
        'firstRun': first_run,
        'newCount': len(new_items),
        'prevFetchedAt': (json.load(open(OUT_JSON, encoding='utf-8')).get('fetchedAt')
                          if os.path.exists(OUT_JSON) else ''),
        'items': out[:60],
    }
    with open(OUT_JSON, 'w', encoding='utf-8') as f:
        json.dump(payload, f, ensure_ascii=False, indent=1)
    with open(OUT_JS, 'w', encoding='utf-8') as f:
        f.write('/* 自动生成，请勿手改。重新生成：python scripts/collect/notice.py */\n')
        f.write('window.ADVISOR_NOTICES = ' + json.dumps(payload, ensure_ascii=False) + ';\n')

    if first_run:
        print(f'  首次采集，共 {len(out)} 条（作为基线，不标记新增）')
    else:
        print(f'  共 {len(out)} 条，其中新增 {len(new_items)} 条')
        for it in new_items[:10]:
            print(f'    + [{it["school"]}] {it["title"][:48]}')
    print(f'  → {OUT_JSON} / {OUT_JS}')


if __name__ == '__main__':
    run()
