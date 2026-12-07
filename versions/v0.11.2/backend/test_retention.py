import importlib.util
from pathlib import Path
import os
import sqlite3
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('retention', Path(__file__).parents[1] / 'deploy/retention.py')
retention = importlib.util.module_from_spec(spec)
spec.loader.exec_module(retention)

class RetentionTest(unittest.TestCase):
    def test_exact_three_and_live_data_preserved(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / 'app'; uploads = Path(tmp) / 'uploads'; backups = Path(tmp) / 'backups'
            releases = root / 'releases'
            for p in (releases, uploads, backups): p.mkdir(parents=True)
            for version in ('v0.7.9','v0.8.0','v0.9.0','v0.10.0'):
                (releases / version).mkdir(); (releases / version / 'app.js').write_text(version)
                (uploads / ('family-ledger-' + version)).mkdir()
                (uploads / ('family-ledger-' + version + '.tar.gz')).write_text('archive')
            (root / 'current').symlink_to(releases / 'v0.10.0')
            live = backups / 'ledger.sqlite3';live.write_text('do not touch')
            for n in range(5):
                p=backups / ('ledger-20261206-00000%d.sqlite3' % n)
                with sqlite3.connect(p) as db: db.execute('CREATE TABLE test (id INTEGER)')
                os.utime(p,(n+1,n+1))
            result=retention.plan(root,uploads,backups)
            self.assertEqual(result['keep_versions'],['v0.10.0','v0.8.0','v0.9.0'])
            self.assertEqual(result['delete_count'],5)
            retention.apply(result,root)
            self.assertEqual(len(list(releases.iterdir())),3)
            self.assertEqual(len(list(backups.glob('ledger-*.sqlite3'))),3)
            self.assertEqual(live.read_text(),'do not touch')
            self.assertTrue((root/'current'/'app.js').exists())
            self.assertEqual(retention.plan(root,uploads,backups)['delete_count'],0)

if __name__ == '__main__': unittest.main()
