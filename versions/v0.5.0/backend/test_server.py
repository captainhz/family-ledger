"""End-to-end tests with separate cookies and a temporary SQLite database."""
import importlib.util
import json
from pathlib import Path
import tempfile
import threading
import unittest
import urllib.request
import urllib.error
from http.cookiejar import CookieJar
from http.server import ThreadingHTTPServer

spec = importlib.util.spec_from_file_location("ledger_server", Path(__file__).with_name("server.py"))
server = importlib.util.module_from_spec(spec)
spec.loader.exec_module(server)


class BackendTest(unittest.TestCase):
    def test_shared_ledger(self):
        with tempfile.TemporaryDirectory() as directory:
            server.DB_PATH = Path(directory) / "test.sqlite3"
            server.init_db()
            http = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
            origin = "http://127.0.0.1:" + str(http.server_port)
            server.PUBLIC_ORIGIN = origin
            thread = threading.Thread(target=http.serve_forever, daemon=True)
            thread.start()
            clients = [
                urllib.request.build_opener(urllib.request.HTTPCookieProcessor(CookieJar()))
                for _ in range(4)
            ]
            def call(client, path, method="GET", data=None, csrf=None, origin_header=origin):
                headers = {"Origin": origin_header}
                if csrf:
                    headers["X-CSRF-Token"] = csrf
                if data is not None:
                    headers["Content-Type"] = "application/json"
                req = urllib.request.Request(origin + path, data=json.dumps(data).encode() if data is not None else None, headers=headers, method=method)
                try:
                    with client.open(req) as result:
                        return result.status, json.load(result)
                except urllib.error.HTTPError as error:
                    return error.code, json.load(error)
            try:
                password = "family-test-12345"
                self.assertEqual(call(clients[0], "/api/register", "POST", {"username": "owner", "password": password})[0], 200)
                me = call(clients[0], "/api/me")[1]
                ledger = {"schemaVersion": 2, "entries": [], "members": ["owner"], "rules": {}, "batches": [], "accounts": [], "taxonomy": [{"name": "资金转移", "active": True, "children": []}], "recurring": [], "budgets": {}}
                self.assertEqual(call(clients[0], "/api/ledger", "PUT", {"revision": 0, "data": ledger})[0], 403)
                self.assertEqual(call(clients[0], "/api/ledger", "PUT", {"revision": 0, "data": ledger}, me["csrf"])[0], 200)
                self.assertEqual(call(clients[0], "/api/ledger", "PUT", {"revision": 0, "data": ledger}, me["csrf"])[0], 409)
                invite = call(clients[0], "/api/invites", "POST", {"role": "viewer"}, me["csrf"])[1]["code"]
                self.assertEqual(call(clients[1], "/api/register", "POST", {"username": "viewer", "password": password, "invite": invite})[0], 200)
                viewer = call(clients[1], "/api/me")[1]
                self.assertEqual(call(clients[1], "/api/ledger")[1]["data"], ledger)
                self.assertEqual(call(clients[1], "/api/ledger", "PUT", {"revision": 1, "data": ledger}, viewer["csrf"])[0], 403)
                self.assertEqual(call(clients[2], "/api/register", "POST", {"username": "reuse", "password": password, "invite": invite})[0], 400)
                self.assertEqual(call(clients[2], "/api/register", "POST", {"username": "outsider", "password": password})[0], 200)
                self.assertIsNone(call(clients[2], "/api/ledger")[1]["data"])
                self.assertEqual(call(clients[2], "/api/members/role", "POST", {"userId": viewer["userId"], "role": "editor"}, call(clients[2], "/api/me")[1]["csrf"])[0], 404)
                self.assertEqual(call(clients[0], "/api/members/role", "POST", {"userId": viewer["userId"], "role": "editor"}, me["csrf"])[0], 200)
                self.assertEqual(call(clients[1], "/api/ledger", "PUT", {"revision": 1, "data": ledger}, viewer["csrf"])[0], 200)
                self.assertEqual(call(clients[3], "/api/ledger")[0], 401)
                self.assertEqual(call(clients[0], "/api/invites", "POST", {"role": "editor"}, me["csrf"], "https://other.example")[0], 403)
                for path in ["/backend/data/ledger.sqlite3", "/backend/server.py", "/../backend/server.py"]:
                    self.assertEqual(call(clients[0], path)[0], 404)
                with server.connect() as db:
                    self.assertEqual(db.execute("SELECT revision FROM households WHERE id=?", (me["householdId"],)).fetchone()[0], 2)
                    self.assertEqual(db.execute("SELECT COUNT(*) FROM audit").fetchone()[0], 2)
                self.assertEqual(call(clients[0], "/api/logout", "POST", {}, me["csrf"])[0], 200)
                self.assertEqual(call(clients[0], "/api/me")[0], 401)
                self.assertEqual(call(clients[0], "/api/login", "POST", {"username": "owner", "password": password})[0], 200)
                self.assertEqual(call(clients[0], "/api/ledger")[1]["revision"], 2)
            finally:
                http.shutdown()
                http.server_close()
                thread.join()


if __name__ == "__main__":
    unittest.main()
