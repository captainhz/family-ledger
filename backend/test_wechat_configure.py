"""Verify private config preservation and rollback without using live credentials."""
import importlib.util
import io
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('configure_wechat',Path(__file__).resolve().parent.parent/'deploy/configure_wechat.py')
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)


class ConfigureTest(unittest.TestCase):
    def run_case(self, folder, entries, response, restart_failure=False):
        target=Path(folder)/'private.env'
        original=b'LEDGER_ORIGIN=https://example.com\nOTHER_PRIVATE_SETTING=unchanged\nLEDGER_WECHAT_APPID=old\n'
        target.write_bytes(original)
        real_path=Path
        def path(value):return target if value=='/etc/family-ledger.env' else real_path(value)
        output=io.StringIO()
        with patch.object(module,'require_terminal'),patch.object(module,'Path',side_effect=path),patch.object(module.os,'geteuid',return_value=0),patch.object(module.getpass,'getpass',side_effect=entries),patch.object(module.subprocess,'run',side_effect=[RuntimeError('restart failed'),None] if restart_failure else None),patch.object(module.urllib.request,'urlopen',return_value=io.StringIO(response)),patch('sys.stdout',output):
            try:module.main()
            except SystemExit:pass
        return target,original,output.getvalue()

    def test_preserve_private_settings_and_permissions(self):
        with tempfile.TemporaryDirectory() as folder:
            target,old,output=self.run_case(folder,['a'*32]*2,'{"enabled":true}')
            text=target.read_text()
            self.assertIn('OTHER_PRIVATE_SETTING=unchanged',text)
            self.assertIn('LEDGER_ORIGIN=https://example.com',text)
            self.assertEqual(text.count('LEDGER_WECHAT_APPID='),1)
            self.assertEqual(target.stat().st_mode&0o777,0o600)
            self.assertNotIn('a'*32,output)

    def test_mismatch_does_not_write(self):
        with tempfile.TemporaryDirectory() as folder:
            target,old,_=self.run_case(folder,['a'*32,'b'*32],'{}')
            self.assertEqual(target.read_bytes(),old)

    def test_restart_failure_restores_original(self):
        with tempfile.TemporaryDirectory() as folder:
            target,old,output=self.run_case(folder,['a'*32]*2,'{}',True)
            self.assertEqual(target.read_bytes(),old)
            self.assertNotIn('a'*32,output)

if __name__=='__main__':unittest.main()
