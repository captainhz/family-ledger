"""Run the native client against a private temporary HTTP/SQLite service."""
import importlib.util
import os
from pathlib import Path
import subprocess
import tempfile
import threading
import unittest
from unittest.mock import patch
from http.server import ThreadingHTTPServer

class NativeClientTest(unittest.TestCase):
    def test_native_client(self):
        root = Path(__file__).resolve().parent.parent
        spec = importlib.util.spec_from_file_location('native_test_server', root / 'backend/server.py')
        server = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(server)
        with tempfile.TemporaryDirectory() as temp:
            server.DB_PATH = Path(temp) / 'native.sqlite3'
            server.init_db()
            http = ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
            origin = 'http://127.0.0.1:' + str(http.server_port)
            server.PUBLIC_ORIGIN = origin
            thread = threading.Thread(target=http.serve_forever, daemon=True)
            thread.start()
            try:
                fake = {'transactions': [{'imageIndex': 0, 'documentType': 'payment', 'name': '识别测试商户', 'date': '2026-12-08', 'amount': '12.34', 'category': '餐饮', 'subcategory': '买菜', 'type': 'expense', 'confidence': 0.95}]}
                with patch.object(server.vision, 'request_model', return_value=fake), patch.dict(os.environ, {'LEDGER_WECHAT_APPID':'wx0123456789abcdef','LEDGER_WECHAT_APPSECRET':'temporary-test-only'}), patch.object(server.wechat_auth, 'exchange', return_value=('wx0123456789abcdef','native-test-openid')):
                    subprocess.run(['node', 'backend/test_miniprogram_service.cjs', origin], cwd=root, check=True, timeout=45)
            finally:
                http.shutdown()
                http.server_close()
                thread.join()

if __name__ == '__main__':
    unittest.main()
