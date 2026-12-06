# -*- coding: utf-8 -*-
"""探测各校数据接口当前可用性（只发少量请求，不做全量抓取）"""
import sys, os, json, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')

import netclient as h


def probe(name, fn):
    t0 = time.time()
    try:
        ok, info = fn()
    except Exception as e:
        ok, info = False, f'{type(e).__name__}: {str(e)[:100]}'
    print(f"[{'OK  ' if ok else 'FAIL'}] {name:<18} {int((time.time()-t0)*1000):>5}ms  {info}")
    return ok


def njau():
    url = 'https://nx.njau.edu.cn/system/resource/tsites/portal/queryteacher.jsp'
    st, txt = h.request(url + '?viewid=1094779&siteOwner=1986541630', timeout=25)
    return st == 200 and len(txt) > 200, f"HTTP {st}, {len(txt)} chars, head={txt[:60]!r}"


def caas():
    url = 'http://caas.teacher.360eol.com/teacher/ajax/searchTeacher'
    st, js = h.get_json(url, {'page': 1, 'limit': 3, 'keyword': ''}, timeout=25)
    if js is None:
        st2, txt = h.request(url, {'page': 1, 'limit': 3, 'keyword': ''}, timeout=25)
        return False, f"HTTP {st2}, 非JSON {txt[:60]!r}"
    return st == 200, f"keys={list(js)[:5]}"


def cau():
    url = 'https://faculty.cau.edu.cn/_wp3services/generalQuery'
    payload = {
        'queryObj': 'cauTeachers',
        'conditions': json.dumps([{"field": "exField5", "value": "博导", "judge": "like"}]),
        'pageIndex': 1, 'pageSize': 3, 'sorts': '[]'
    }
    st, js = h.get_json(url, payload, timeout=30)
    if js is None:
        return False, f"HTTP {st}, 非JSON"
    return st == 200, f"keys={list(js)[:6]}, total={js.get('total') or js.get('totalCount') or '?'}"


def cnrri():
    st, txt = h.request('http://cnrri.caas.cn/yjspy/szll/index.htm', timeout=25)
    return st == 200, f"HTTP {st}, {len(txt)} chars"


def igdb():
    st, txt = h.request('http://www.genetics.cas.cn/yjdw/', timeout=25)
    return st == 200, f"HTTP {st}, {len(txt)} chars"


def hzau():
    st, txt = h.request('https://croplab.hzau.edu.cn/yjdw/xsdw.htm', timeout=25)
    return st == 200, f"HTTP {st}, {len(txt)} chars"


def zju():
    st, txt = h.request('http://www.cab.zju.edu.cn/chinese', timeout=25)
    return st == 200, f"HTTP {st}, {len(txt)} chars"


def agis():
    st, txt = h.request('http://www.agis.org.cn/', timeout=25)
    return st == 200, f"HTTP {st}, {len(txt)} chars"


def nfy():
    st, txt = h.request('http://nfy.caas.cn/', timeout=25)
    return st == 200, f"HTTP {st}, {len(txt)} chars"


CASES = [
    ('南京农大 教师库', njau),
    ('农科院 导师库', caas),
    ('中国农大 博导库', cau),
    ('中国水稻所 师资', cnrri),
    ('遗传发育所 PI', igdb),
    ('华农 国重实验室', hzau),
    ('浙大 农学院', zju),
    ('深圳基因组所', agis),
    ('南繁研究院', nfy),
]

if __name__ == '__main__':
    print('== 各校数据源连通性 ==\n')
    n = 0
    for name, fn in CASES:
        n += probe(name, fn)
        time.sleep(0.6)
    print(f'\n可用 {n}/{len(CASES)}')
