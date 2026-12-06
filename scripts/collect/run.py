# -*- coding: utf-8 -*-
"""采集器入口

用法：
    python scripts/collect/run.py --list
    python scripts/collect/run.py --source caas            # 只出报告，不改数据
    python scripts/collect/run.py --source cnrri --apply    # 确认后写入 source.json

采集完记得重新编译前端数据：
    python scripts/build_data.py
"""
import sys
import os
import argparse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')

SOURCES = {
    'caas': ('中国农科院导师库（覆盖作科所/水稻所/基因组所/南繁院）', 'caas'),
    'cnrri': ('中国水稻研究所 师资名录（博导表 + 硕导表）', 'cnrri'),
}


def main():
    ap = argparse.ArgumentParser(description='导师数据库采集器')
    ap.add_argument('--source', help='数据源标识，见 --list')
    ap.add_argument('--apply', action='store_true', help='审核报告后写入 source.json')
    ap.add_argument('--list', action='store_true', help='列出可用数据源')
    args = ap.parse_args()

    if args.list or not args.source:
        print('可用数据源：\n')
        for k, (desc, _) in SOURCES.items():
            print(f'  {k:<8} {desc}')
        print('\n示例：python scripts/collect/run.py --source caas')
        print('     python scripts/collect/run.py --source caas --apply')
        return

    if args.source not in SOURCES:
        print(f'未知数据源：{args.source}。用 --list 查看。')
        return

    mod = __import__(SOURCES[args.source][1])
    mod.run(apply=args.apply)


if __name__ == '__main__':
    main()
