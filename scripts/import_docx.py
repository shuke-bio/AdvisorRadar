# -*- coding: utf-8 -*-
"""从 Word 导师名单导入 -> data/source.json

用法：
    python scripts/import_docx.py 名单.docx

适配格式：每所学校一个「姓名/职称 | 单位·课题组 | 官网研究方向 | 近年代表论文 | 核实状态」
五列表格，外加一个两列的「存疑·待核实」表；学校标题形如「1. 南京农业大学」。
其他排版可在 SCHOOLS 与列号处调整。

清洗规则：
  1. 姓名去掉末尾等级词（二级/三级）
  2. 导师类型按标题判定，"博导资格待核实" 标 uncertain
  3. 从附注解析硕导/横跨条目
  4. 学院从单位字段提取，兜底到学校默认学院
  5. 去掉针对具体读者的批注（"与你…契合"等），保证数据可给任何人用
"""
import sys
import os
import zipfile
import json
import re
import datetime
from xml.etree import ElementTree as ET

NS = {'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}

PROJ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(PROJ, 'data')
os.makedirs(OUT, exist_ok=True)

if len(sys.argv) > 1:
    SRC = sys.argv[1]
else:
    print('用法: python scripts/import_docx.py 名单.docx')
    sys.exit(1)
if not os.path.exists(SRC):
    print(f'文件不存在：{SRC}')
    sys.exit(1)

SCHOOLS = [
    ("南京农业大学", "NJAU", "江苏南京", ["农学院", "植物保护学院", "生命科学学院", "资源与环境科学学院"],
     ["njau.edu.cn"]),
    ("华中农业大学", "HZAU", "湖北武汉", ["植物科学技术学院", "生命科学技术学院"],
     ["hzau.edu.cn"]),
    ("浙江大学", "ZJU", "浙江杭州", ["农业与生物技术学院"],
     ["zju.edu.cn"]),
    ("中国水稻研究所", "CNRRI", "浙江杭州", ["中国水稻研究所"],
     ["cnrri.caas.cn"]),
    ("中国农业科学院作物科学研究所", "ICS", "北京", ["作物科学研究所"],
     ["ics.caas.cn"]),
    ("中国科学院遗传与发育生物学研究所", "IGDB", "北京", ["遗传发育所"],
     ["genetics.cas.cn"]),
    ("深圳农业基因组研究所", "AGIS", "广东深圳", ["农业基因组研究所"],
     ["agis.org.cn"]),
    ("国家南繁研究院", "NFY", "海南三亚", ["南繁研究院"],
     ["nfy.caas.cn"]),
    ("中国农业大学", "CAU", "北京", ["农学院", "生物学院"],
     ["cau.edu.cn"]),
]

with zipfile.ZipFile(SRC) as z:
    root = ET.fromstring(z.read('word/document.xml').decode('utf-8'))
body = root.find('w:body', NS)


def ptext(p):
    return ''.join(t.text or '' for t in p.findall('.//w:t', NS)).strip()


def cell_text(tc):
    parts = []
    for p in tc.findall('./w:p', NS):
        t = ptext(p)
        if t:
            parts.append(t)
    return '\n'.join(parts).strip()


tables, notes = [], {}
cur = None
for child in body:
    tag = child.tag.split('}')[-1]
    if tag == 'p':
        t = ptext(child)
        if not t:
            continue
        m = re.match(r'^\d+\.\s*(.+)$', t)
        if m:
            nm = m.group(1).strip()
            for full, code, *_ in SCHOOLS:
                if nm == full or nm in full or full in nm:
                    cur = code
                    notes.setdefault(code, [])
                    break
        if cur:
            notes.setdefault(cur, []).append(t)
    elif tag == 'tbl':
        rows = [[cell_text(tc) for tc in r.findall('./w:tc', NS)]
                for r in child.findall('./w:tr', NS)]
        tables.append({'school': cur, 'rows': rows})

SCHOOL_MAP = {code: {'name': full, 'city': city, 'colleges': cols, 'domains': dom}
              for full, code, city, cols, dom in SCHOOLS}

# 个人化/过程性表述，属于内部备注，不进产品数据
PERSONAL = re.compile(r'，?\s*(与你(课题)?同题|与你最匹配|与你最接近|与你(的)?方向高度契合)[^，。）]*')


def strip_marks(s):
    """清掉版本标记与内部分析痕迹"""
    s = re.sub(r'【v\d+[a-z]?[^】]*】', '', s)   # 版本标记（v2 / v3 / v4c 等）
    s = re.sub(r'【[^】]*】', '', s)
    s = re.sub(r'\s*——\s*$', '', s)
    return re.sub(r'\s{2,}', ' ', s).strip('；;、 ')


def depersonalize(s):
    """把原始批注里针对某个具体读者的话改成中性表述，产品要能给任何人用。"""
    if not s:
        return s
    s = re.sub(r'[；;，,]\s*与你[^；;，。]*?(契合|相关|同题)[^；;，。]*', '', s)
    s = re.sub(r'与你[^；;，。]*?(契合|相关|同题)[^；;，。]*', '', s)
    s = re.sub(r'[，,]\s*是否纳入由你决定', '，是否纳入需自行判断', s)
    s = re.sub(r'是否纳入由你决定', '是否纳入需自行判断', s)
    s = s.replace('按你的规则', '按方向规则')
    s = re.sub(r'你\d+/\d+[^，。）]*?(报告|已列为)' , '相关报告', s)
    s = re.sub(r'[；;]{2,}', '；', s)
    s = re.sub(r'[，,]\s*[；;]', '；', s)
    return s.strip('；;，, ')


def clean_name(s):
    s = s.replace('\n', ' ').strip()
    s = re.sub(r'(一级|二级|三级|四级)$', '', s)
    return s


def split_name_title(s):
    s = s.replace('\n', ' ').strip()
    keys = ['中国工程院院士', '中国科学院院士', '美国科学院院士', '发展中国家科学院院士',
            '教授', '研究员', '副教授', '副研究员', '青年PI', '讲师', '助理研究员', '院士']
    best = None
    for k in keys:
        i = s.find(k)
        if i > 0 and (best is None or i < best[0]):
            best = (i, k)
    if best:
        return clean_name(s[:best[0]]), s[best[0]:].strip()
    m = re.match(r'^([\u4e00-\u9fa5·]{2,5})(.*)$', s)
    return (clean_name(m.group(1)), m.group(2).strip()) if m else (s, '')


def infer_degree(title, name_raw, status):
    """返回 phd / both / msc / cross / uncertain / unknown"""
    t = title + ' ' + name_raw
    if '待核实' in t or '待确认' in t:
        return 'uncertain'
    if re.search(r'博（硕）士导师|博\(硕\)士导师', t):
        return 'both'
    phd = bool(re.search(r'博士[^·，,]{0,4}导师|博导|学术学位博导|Supervisor of Doctorate', t))
    msc = bool(re.search(r'硕导|硕士[^·，,]{0,4}导师', t))
    if phd and msc:
        return 'both'
    if phd:
        return 'phd'
    if msc:
        return 'msc'
    if '院士' in t:
        return 'phd'      # 院士必然带博士
    return 'unknown'


def pick_college(dept, code):
    """从单位字段提取学院名"""
    cands = SCHOOL_MAP[code]['colleges']
    for c in cands:
        if c in dept:
            return c
    # 常见别名
    alias = {'植物科技学院': '植物科学技术学院', '生科院': '生命科学技术学院',
             '生命科技学院': '生命科学技术学院', '农学与生物技术学院': '农业与生物技术学院'}
    for k, v in alias.items():
        if k in dept:
            return v
    if '学院' in dept:
        m = re.search(r'([\u4e00-\u9fa5]{2,12}学院)', dept)
        if m:
            return m.group(1)
    return cands[0]


def clean_title(title):
    """'教授·博导·国家杰青' -> ('教授', ['博导','国家杰青'])"""
    parts = [x.strip() for x in re.split(r'[·]', title) if x.strip()]
    rank = ['教授', '研究员', '副教授', '副研究员', '讲师', '助理研究员', '青年PI']
    title_main = ''
    for p in parts:
        for r in rank:
            if p.startswith(r):
                title_main = r
                break
        if title_main:
            break
    # 荣誉只保留真正的头衔，剔除重复的职称
    honors = [p for p in parts
              if not re.search(r'博导|硕导|导师', p) and p not in rank and p != title_main]
    return title_main, honors


# ---------- 主表 ----------
teachers, doubts = [], []
for tb in tables:
    rows = tb['rows']
    if not rows:
        continue
    header = ' '.join(rows[0])
    code = tb['school']
    for r in rows[1:]:
        if not any(x.strip() for x in r):
            continue
        if '单位' in header and '研究方向' in header and len(r) >= 5:
            name, title = split_name_title(r[0])
            dept = r[1].replace('\n', ' ').strip()
            direction = depersonalize(strip_marks(PERSONAL.sub('', r[2].replace('\n', ' ').strip())))
            t_main, honors = clean_title(title)
            teachers.append({
                'name': name,
                'school': code,
                'college': pick_college(dept, code),
                'collegeGuessed': False,
                'dept': dept,
                'title': t_main,
                'honors': honors,
                'degree': infer_degree(title, r[0], r[4]),
                'direction': direction,
                'papers': depersonalize(r[3].replace('\n', ' ').strip()),
                'status': depersonalize(strip_marks(PERSONAL.sub('', r[4].replace('\n', ' ').strip()))),
                'tier': 'main',
                'url': '',
            })
        elif '不确定点' in header and len(r) >= 2:
            doubts.append({
                'name': clean_name(r[0].split('、')[0].split('（')[0].replace('——', '')),
                'name_raw': r[0].replace('\n', ' ').strip(),
                'school': code,
                'reason': depersonalize(r[1].replace('\n', ' ').strip()),
                'tier': 'doubt',
            })

# ---------- 附注：硕导 / 横跨 ----------
BAD_NAMES = {'附注', '横跨', '硕导', '博导', '说明', '备注', '统一数据来源', '明确', '可选',
             '存疑', '青年', '核实来源', '来源', '首席', '院士', '教授'}

# 个人化/过程性表述，属于内部备注，不进产品数据
RANK_RE = re.compile(r'^(副教授|副研究员|教授|研究员|副研|助研|讲师|助理研究员|青年PI|博士)')


def parse_note_inner(inner):
    """'副教授，种子耐盐萌发；备注' -> (title, direction, extra_note)"""
    s = inner.strip('。；、 ）')
    s = re.sub(r'）\s*。?\s*（.*$', '', s)        # 去掉嵌套括号残渣
    s = re.sub(r'）\s*。.*$', '', s)
    s = strip_marks(s)
    s = PERSONAL.sub('', s).strip()
    m = RANK_RE.match(s)
    if m:
        title = m.group(1)
        rest = re.sub(r'^[，,、\s]+', '', s[m.end():])
    else:
        title, rest = '', s
    # 去掉纯标记词
    rest = re.sub(r'^[（(]?(横跨|可备选)[）)]?[，,、]?', '', rest)
    rest = re.sub(r'[，,、\s]*横跨$', '', rest)
    # 拆出过程性备注
    note = ''
    mm = re.search(r'[；;，,]\s*(官网.{0,20}|水稻命中\s*\d+\s*次|博导资格待核实.*)$', rest)
    if mm:
        note = mm.group(1).strip()
        rest = rest[:mm.start()].strip()
    return title, rest.strip(), note


note_items = []
for code, paras in notes.items():
    for p in paras:
        if not re.search(r'硕导|横跨|青年PI|提前联系', p):
            continue
        if len(p) < 12:
            continue
        is_cross = bool(re.search(r'横跨', p))
        body_txt = p
        if '：' in body_txt:
            body_txt = body_txt.split('：', 1)[1]
        # 段落级截断：去掉句末补充说明
        body_txt = re.split(r'\)[。．]', body_txt)[0]
        matches = list(re.finditer(r'([\u4e00-\u9fa5]{2,4})（', body_txt))
        for i, m in enumerate(matches):
            nm = m.group(1)
            if nm in BAD_NAMES or nm.endswith('附注'):
                continue
            end = matches[i + 1].start() if i + 1 < len(matches) else len(body_txt)
            inner = body_txt[m.end():end]
            title, dirn, extra = parse_note_inner(inner)
            if not dirn or len(dirn) < 2:
                continue
            note_items.append({
                'name': nm,
                'school': code,
                'college': SCHOOL_MAP[code]['colleges'][0] if len(SCHOOL_MAP[code]['colleges']) == 1 else '',
                'collegeGuessed': True,
                'dept': '',
                'title': title,
                'honors': [],
                'degree': 'cross' if is_cross else 'msc',
                'direction': dirn,
                'papers': '',
                'status': ('来自文档附注' + ('（横跨方向）' if is_cross else '（硕导/青年PI层）')
                           + (('；' + extra) if extra else '')),
                'tier': 'note',
                'url': '',
            })

# 去重：附注条目若已在主表出现则丢弃
seen = {(t['school'], t['name']) for t in teachers}
note_items = [n for n in note_items if (n['school'], n['name']) not in seen]

# ---------- 打 id ----------
def mkid(t, idx):
    return f"{t['school']}-{idx:03d}"

all_rec = teachers + note_items
for i, t in enumerate(all_rec, 1):
    t['id'] = mkid(t, i)

data = {
    'meta': {
        'version': '1.0',
        'generatedFrom': '九校水稻方向博士导师名单（遗传育种·基因功能·生物技术）v4e.docx',
        'generatedAt': datetime.date.today().isoformat(),
        'note': '数据以各校官网/导师库为准，报考前须以当年招生简章与学院博导目录复核',
        'schools': [
            {'code': code, 'name': info['name'], 'city': info['city'],
             'colleges': info['colleges'], 'domains': info['domains']}
            for code, info in SCHOOL_MAP.items()
        ],
    },
    'teachers': all_rec,
    'doubts': doubts,
}

with open(os.path.join(OUT, 'source.json'), 'w', encoding='utf-8') as f:
    json.dump(data, f, ensure_ascii=False, indent=1)

from collections import Counter
print('正选:', len(teachers), '附注:', len(note_items), '存疑:', len(doubts))
print('degree:', Counter(t['degree'] for t in all_rec))
print('tier:', Counter(t['tier'] for t in all_rec))
print('college 样例:', Counter(t['college'] for t in all_rec).most_common(12))
