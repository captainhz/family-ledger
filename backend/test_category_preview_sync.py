"""Use synthetic categories to verify local preview synchronization, never live data."""
import copy
import hashlib
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('preview_sync', ROOT / 'scripts/sync-category-previews.py')
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)


class PreviewSyncTest(unittest.TestCase):
    def snapshot(self):
        groups = [{'name': '测试分类', 'order': 1, 'icon': 'alpha', 'children': [{'name': '测试子类', 'order': 1, 'icon': 'alpha'}]}]
        return {'schemaVersion': 1, 'verifiedAt': '2026-01-01T00:00:00+08:00', 'primaryCount': 1,
                'secondaryCount': 1, 'groups': groups, 'sha256': hashlib.sha256(json.dumps(groups, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()}

    def test_generation_is_idempotent_and_detects_drift(self):
        html = """<html>9 个一级分类 9 个二级分类 9 个独立图形<script>
const P={
alpha:'<circle cx="12" cy="12" r="8"/>'
};
const groups=[
{name:'旧数据',icon:'alpha',children:[]}
];
const labels={alpha:'圆形'};
const usage={};
</script></html>"""
        md = '| 一级分类 | 一级主体 | 二级分类主体 |\n|---|---|---|\n| 旧数据 | 旧图 | 无 |\n'
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            source = root / 'source.json'
            source.write_text(json.dumps(self.snapshot(), ensure_ascii=False))
            for filename in sync.PREVIEWS:
                (root / filename).write_text(html)
            (root / sync.DOCUMENT).write_text(md)
            with patch.object(sync, 'ROOT', root), patch('sys.argv', ['sync', '--source', str(source)]):
                sync.main()
            with patch.object(sync, 'ROOT', root), patch('sys.argv', ['sync', '--source', str(source), '--check']):
                sync.main()
                path = root / sync.PREVIEWS[0]
                path.write_text(path.read_text().replace('测试子类', '被改动的子类'))
                with self.assertRaisesRegex(AssertionError, '与快照不一致'):
                    sync.main()

    def test_snapshot_rejects_wrong_count_order_and_hash(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'source.json'
            for field, value in [('secondaryCount', 2), ('sha256', 'stale')]:
                snapshot = copy.deepcopy(self.snapshot())
                snapshot[field] = value
                path.write_text(json.dumps(snapshot, ensure_ascii=False))
                with self.assertRaises(AssertionError):
                    sync.read_snapshot(path)
            snapshot = self.snapshot()
            snapshot['groups'][0]['children'][0]['order'] = 2
            path.write_text(json.dumps(snapshot, ensure_ascii=False))
            with self.assertRaises(AssertionError):
                sync.read_snapshot(path)


if __name__ == '__main__':
    unittest.main()
