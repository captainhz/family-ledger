"""Synchronize local design previews from an ignored, verified category snapshot.

The snapshot contains private household category names and must stay in private-data/.
This script never connects to the ledger, changes its data, or reads credentials.
"""
import argparse
import hashlib
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PREVIEWS = ['分类图标新版方案预览.html', '全部新设计图标预览.html']
DOCUMENT = '分类图标优化方案-v2-2026-12-12.md'


def js(value):
    return json.dumps(value, ensure_ascii=False, indent=2).replace('<', '\\u003c').replace('\u2028', '\\u2028').replace('\u2029', '\\u2029')


def read_snapshot(path, expected=None):
    source = json.loads(path.read_text())
    groups = source['groups']
    assert len({g['name'] for g in groups}) == len(groups), '一级分类重名'
    for i, group in enumerate(groups):
        assert group['name'] and group['order'] == i + 1, '一级顺序与名称无效'
        assert len({c['name'] for c in group['children']}) == len(group['children']), '同一一级下存在重名子类'
        for j, child in enumerate(group['children']):
            assert child['name'] and child['order'] == j + 1, '二级顺序与名称无效'
    count = sum(len(g['children']) for g in groups)
    assert source['primaryCount'] == len(groups) and source['secondaryCount'] == count, '快照数量不一致'
    if expected is not None:
        assert count == expected, f'实际二级分类 {count}，与已核实的 {expected} 不一致'
    checksum = hashlib.sha256(json.dumps(groups, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()
    assert source['sha256'] == checksum, '快照校验值不匹配，请重新核对来源'
    for name, item in source.get('extraIcons', {}).items():
        assert re.fullmatch(r'[A-Za-z]\w*', name), '图标编号无效'
        tree = ET.fromstring('<svg>' + item['svg'] + '</svg>')
        assert all(n.tag in {'svg', 'path', 'circle', 'rect', 'line', 'ellipse', 'polygon', 'polyline', 'g'} for n in tree.iter()), '不支持的图形标签'
        assert all(not a.lower().startswith('on') and a not in {'href', 'src', 'style'} for n in tree.iter() for a in n.attrib), '图形包含不支持的属性'
    return source


def render_preview(text, source):
    meta = {k: source[k] for k in ['schemaVersion', 'verifiedAt', 'primaryCount', 'secondaryCount', 'sha256']}
    meta_line = 'const categorySnapshotMeta=' + json.dumps(meta, ensure_ascii=False, separators=(',', ':')) + ';\n'
    text = re.sub(r'const categorySnapshotMeta=[^\n]+;\n', '', text)
    groups = [{'name': g['name'], 'icon': g['icon'], 'children': [[c['name'], c['icon']] for c in g['children']]} for g in source['groups']]
    replacement = meta_line + 'const groups=' + js(groups) + ';'
    text, count = re.subn(r'const groups\s*=\s*\[[\s\S]*?\n\];', lambda _: replacement, text, count=1)
    assert count == 1, '未找到完整分类数据块'
    text = re.sub(r'/\* category-snapshot-extra-icons:start \*/[\s\S]*?/\* category-snapshot-extra-icons:end \*/\n?', '', text)
    if source.get('extraIcons'):
        extras = {name: item['svg'] for name, item in source['extraIcons'].items()}
        block = '/* category-snapshot-extra-icons:start */\nObject.assign(P,' + js(extras) + ');\n/* category-snapshot-extra-icons:end */\n'
        text = text.replace(meta_line, block + meta_line, 1)
        if 'const labels=' in text:
            text = re.sub(r'/\* category-snapshot-labels:start \*/[\s\S]*?/\* category-snapshot-labels:end \*/\n?', '', text)
            labels = {name: item['label'] for name, item in source['extraIcons'].items()}
            block = '/* category-snapshot-labels:start */\nObject.assign(labels,' + js(labels) + ');\n/* category-snapshot-labels:end */\n'
            text = text.replace('const usage=', block + 'const usage=', 1)
    text = re.sub(r'\d+ 个一级分类', str(source['primaryCount']) + ' 个一级分类', text)
    text = re.sub(r'\d+ 个二级分类', str(source['secondaryCount']) + ' 个二级分类', text)
    # Count library definitions, not category rows; one picture may be used in several design rows.
    obj = re.search(r'const P=\{([\s\S]*?)\n\};', text)
    assert obj, '缺少图形库'
    icons = set(re.findall(r'(?:^|[,{])\s*([A-Za-z]\w*)\s*:', obj[1], re.M))
    icons.update(re.findall(r'P\.([A-Za-z]\w*)\s*=', text))
    icons.update(source.get('extraIcons', {}))
    assert all(g['icon'] in icons and all(c['icon'] in icons for c in g['children']) for g in source['groups']), '分类映射引用了不存在的图形'
    text = re.sub(r'\d+ 个独立图形', str(len(icons)) + ' 个独立图形', text)
    return text


def render_document(text, source, labels):
    rows = []
    for group in source['groups']:
        child_text = '；'.join(c['name'] + '：' + labels[c['icon']] for c in group['children']) or '无二级分类'
        rows.append('| ' + group['name'] + ' | ' + labels[group['icon']] + ' | ' + child_text + ' |')
    pattern = r'(\| 一级分类 \| 一级主体 \| 二级分类主体 \|\n\|---\|---\|---\|\n)(?:\|[^\n]+\|\n)+'
    text, count = re.subn(pattern, lambda m: m[1] + '\n'.join(rows) + '\n', text, count=1)
    assert count == 1, '未找到说明文档分类表'
    text = re.sub(r'(\d+) 个一级(?:分类)?(?:与|和) (\d+) 个二级分类', lambda m: f"{source['primaryCount']} 个一级分类与 {source['secondaryCount']} 个二级分类", text)
    text = re.sub(r'## 本地分类数据一致性\n[\s\S]*?(?=\n## |\Z)', '', text)
    text = text.rstrip() + '\n'
    text += ('\n## 本地分类数据一致性\n\n'
             f"本地清单已于 {source['verifiedAt']} 与在线使用中的分类逐项核对：{source['primaryCount']} 个一级、{source['secondaryCount']} 个二级。"
             '名称、所属一级和顺序以在线账本为准。\n\n'
             '唯一数据源：`private-data/category-preview-source.json`。两份 HTML 与本说明的分类表由同一快照生成；修改后运行 '
             '`python3 scripts/sync-category-previews.py` 更新，运行 `python3 scripts/sync-category-previews.py --check` 校验，避免手动维护多份清单。\n\n'
             f"当前快照 SHA-256：`{source['sha256']}`。此清单及含真实分类的本地预览不提交公开仓库，也不会写回生产账本。\n")
    return text


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=ROOT / 'private-data/category-preview-source.json')
    parser.add_argument('--expected-secondary', type=int)
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    source = read_snapshot(args.source, args.expected_secondary)
    updates = {ROOT / name: render_preview((ROOT / name).read_text(), source) for name in PREVIEWS}
    # Labels are data literals, not executable JavaScript.
    label_text = re.search(r'const labels=\{([^\n]+)\};', updates[ROOT / PREVIEWS[1]])[1]
    labels = dict(re.findall(r"(\w+):'([^']+)'", label_text))
    labels.update({key: value['label'] for key, value in source.get('extraIcons', {}).items()})
    updates[ROOT / DOCUMENT] = render_document((ROOT / DOCUMENT).read_text(), source, labels)
    for path, result in updates.items():
        if args.check:
            assert path.read_text() == result, f'{path.name} 与快照不一致，请重新生成'
        else:
            path.write_text(result)
    print(f"PASS · {'校验' if args.check else '更新'} {len(updates)} 份本地文件：{source['primaryCount']} 个一级、{source['secondaryCount']} 个二级；名称、顺序、图形引用及快照校验一致")


if __name__ == '__main__':
    main()
