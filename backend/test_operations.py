"""Isolated restore/monitor checks; no production paths or providers."""
import importlib.util
import contextlib
from types import SimpleNamespace
import json
import io
import time
from datetime import datetime, timezone
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch
import server

ROOT=Path(__file__).resolve().parent.parent
def module(name):
    spec=importlib.util.spec_from_file_location(name, ROOT/'deploy'/(name+'.py'))
    value=importlib.util.module_from_spec(spec);spec.loader.exec_module(value);return value

class OperationsTest(unittest.TestCase):
    def test_restore_does_not_touch_source_or_call_network(self):
        with tempfile.TemporaryDirectory() as folder:
            old=server.DB_PATH;server.DB_PATH=Path(folder)/'snapshot.sqlite3'
            try:
                server.init_db()
                snapshot=Path(folder)/'finalized.sqlite3'
                with contextlib.closing(server.connect()) as source, contextlib.closing(sqlite3.connect(snapshot)) as target:
                    source.backup(target)
                before=snapshot.read_bytes()
                with patch('urllib.request.urlopen',side_effect=AssertionError('External calls forbidden')):
                    result=module('restore_check').verify(snapshot,ROOT/'backend',server.DB_PATH.parent/'deletions.jsonl')
                self.assertTrue(result['ok']);self.assertFalse(result['externalCalls'])
                self.assertEqual(before,snapshot.read_bytes())
            finally:server.DB_PATH=old
    def test_missing_or_old_restore_and_backup_warn(self):
        monitor=module('monitor')
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);backups=root/'backups';backups.mkdir(mode=0o700)
            with patch.object(monitor.urllib.request,'urlopen',side_effect=OSError()):
                status=monitor.inspect(root,backups)
                self.assertEqual(status['state'],'warning');self.assertGreaterEqual(len(status['issues']),4)
                self.assertNotIn('password',json.dumps(status))
    def test_certificate_expiry_reminder_threshold(self):
        monitor=module('monitor')
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);backups=root/'backups';backups.mkdir(mode=0o700)
            snapshot=backups/'test.sqlite3';snapshot.write_bytes(b'test');snapshot.chmod(0o600)
            (root/'restore-status.json').write_text(json.dumps(dict(ok=True,checkedAt=time.time())))
            certificate=root/'public.crt';certificate.touch()
            def check(days):
                expiry=datetime.fromtimestamp(time.time()+days*86400,timezone.utc).strftime('%b %d %H:%M:%S %Y GMT')
                with patch.object(monitor.shutil,'disk_usage',return_value=SimpleNamespace(total=10*1024**3,free=5*1024**3)),patch.object(monitor.ssl._ssl,'_test_decode_cert',return_value={'notAfter':expiry}),patch.object(monitor.urllib.request,'urlopen',return_value=io.BytesIO(b'{"ok":true}')):
                    return monitor.inspect(root,backups,certificate)
            self.assertTrue(any('30天' in issue for issue in check(20)['issues']))
            self.assertEqual(check(80)['issues'],[])

if __name__=='__main__':unittest.main()
