"""End-to-end tests with separate cookies and a temporary SQLite database."""
import importlib.util
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch as mock_patch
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
                with clients[0].open(origin + "/phone-ui.js?v=0.11.0") as asset:
                    self.assertEqual(asset.status, 200)
                    self.assertIn(b"function phoneHome", asset.read())
                self.assertTrue(call(clients[0], "/api/setup-status")[1]["needsSetup"])
                password = "Aa123456"
                for weak in ("Aa12345", "aa123456", "AA123456", "Abcdefgh", "12345678"):
                    self.assertEqual(call(clients[0], "/api/register", "POST", {"privacyAccepted": True, "privacyVersion": "2026-12-16", "username": "weakuser", "password": weak})[0], 400)
                self.assertEqual(call(clients[0], "/api/register", "POST", {"privacyAccepted": True, "privacyVersion": "2026-12-16", "username": "owner", "password": password})[0], 200)
                self.assertFalse(call(clients[0], "/api/setup-status")[1]["needsSetup"])
                me = call(clients[0], "/api/me")[1]
                ledger = {"schemaVersion": 2, "entries": [], "members": ["owner"], "rules": {}, "batches": [], "accounts": [], "taxonomy": [{"name": "资金转移", "active": True, "children": []}, {"name": "餐饮", "active": True, "children": [{"name": "饮料咖啡", "active": True}, {"name": "停用子类", "active": False}, {"name": "已删除", "active": True, "deleted": True}]}], "recurring": [], "budgets": {}}
                self.assertEqual(call(clients[0], "/api/ledger", "PUT", {"revision": 0, "data": ledger})[0], 403)
                self.assertEqual(call(clients[0], "/api/ledger", "PUT", {"revision": 0, "data": ledger}, me["csrf"])[0], 200)
                self.assertEqual(call(clients[0], "/api/ledger", "PUT", {"revision": 0, "data": ledger}, me["csrf"])[0], 409)
                invite = call(clients[0], "/api/invites", "POST", {"role": "viewer"}, me["csrf"])[1]["code"]
                self.assertEqual(call(clients[1], "/api/register", "POST", {"privacyAccepted": True, "privacyVersion": "2026-12-16", "username": "viewer", "password": password, "invite": " " + invite + " "})[0], 200)
                viewer = call(clients[1], "/api/me")[1]
                defaults = call(clients[0], "/api/vision/config")[1]
                self.assertEqual(defaults["model"], "kimi-k3.1-pro")
                self.assertFalse(defaults["hasKey"])
                self.assertEqual(call(clients[0], "/api/vision/config", "PUT", {"apiKey": "preset-secret"}, me["csrf"])[0], 200)
                self.assertEqual(call(clients[0], "/api/vision/config")[1]["endpoint"], server.vision.KIMI_ENDPOINT)
                config = {"endpoint": "https://vision.example/v1/chat/completions", "model": "image-model", "apiKey": "test-secret"}
                self.assertEqual(call(clients[0], "/api/vision/config", "PUT", config, me["csrf"])[0], 200)
                public = call(clients[0], "/api/vision/config")[1]
                self.assertTrue(public["hasKey"])
                self.assertNotIn("test-secret", json.dumps(public))
                self.assertEqual(call(clients[1], "/api/vision/config", "PUT", config, viewer["csrf"])[0], 403)
                self.assertEqual(call(clients[1], "/api/vision/extract", "POST", {"images": []}, viewer["csrf"])[0], 403)
                self.assertEqual(call(clients[1], "/api/vision/test", "POST", config, viewer["csrf"])[0], 403)
                with mock_patch.object(server.vision, "test_connection", return_value={"ok": False, "status": 401, "code": "authentication", "message": "认证拒绝"}) as tester:
                    candidate = {**config, "apiKey": "unsaved-secret"}
                    checked = call(clients[0], "/api/vision/test", "POST", candidate, me["csrf"])
                    self.assertEqual((checked[0], checked[1]["status"]), (200, 401))
                    self.assertEqual(tester.call_args[0][0]["api_key"], "unsaved-secret")
                    self.assertEqual(call(clients[0], "/api/me")[0], 200)
                    self.assertEqual(call(clients[0], "/api/vision/test", "POST", candidate, me["csrf"])[0], 429)
                    self.assertEqual(tester.call_count, 1)
                with server.connect() as db:
                    self.assertEqual(db.execute("SELECT api_key FROM vision_config WHERE household_id=?", (me["householdId"],)).fetchone()[0], "test-secret")
                    db.execute("DELETE FROM vision_test_attempts")
                with mock_patch.object(server.vision, "test_connection", return_value={"ok": True}) as tester:
                    self.assertEqual(call(clients[0], "/api/vision/test", "POST", {**config, "apiKey": ""}, me["csrf"])[0], 200)
                    self.assertEqual(tester.call_args[0][0]["api_key"], "test-secret")
                image = "data:image/jpeg;base64,/9j/AA=="
                with mock_patch.object(server.vision, "request_model", return_value={"transactions": [{"imageIndex": 0, "name": "超市", "date": "2026-12-04", "paidAt": "10:00:00", "amount": "12.34", "confidence": .95, "category": "餐饮", "subcategory": "饮料咖啡", "type": "expense"}]}) as provider:
                    extracted = call(clients[0], "/api/vision/extract", "POST", {"images": [image]}, me["csrf"])
                    self.assertEqual(extracted[0], 200)
                    self.assertEqual(extracted[1]["transactions"][0]["cents"], 1234)
                    self.assertEqual(provider.call_args[0][0]["api_key"], "test-secret")
                    self.assertEqual(provider.call_args[0][2]["餐饮"], ["饮料咖啡"])
                    self.assertEqual(extracted[1]["transactions"][0]["subcategory"], "饮料咖啡")
                    self.assertEqual(call(clients[0], "/api/vision/extract", "POST", {"images": [image] * 16}, me["csrf"])[0], 400)
                    self.assertEqual(provider.call_count, 1)
                self.assertEqual(call(clients[1], "/api/ledger")[1]["data"], ledger)
                self.assertEqual(call(clients[1], "/api/ledger", "PUT", {"revision": 1, "data": ledger}, viewer["csrf"])[0], 403)
                self.assertEqual(call(clients[2], "/api/register", "POST", {"privacyAccepted": True, "privacyVersion": "2026-12-16", "username": "reuse", "password": password, "invite": invite})[0], 400)
                self.assertEqual(call(clients[2], "/api/register", "POST", {"privacyAccepted": True, "privacyVersion": "2026-12-16", "username": "outsider", "password": password})[0], 200)
                self.assertIsNone(call(clients[2], "/api/ledger")[1]["data"])
                self.assertEqual(call(clients[2], "/api/members/role", "POST", {"userId": viewer["userId"], "role": "editor"}, call(clients[2], "/api/me")[1]["csrf"])[0], 404)
                self.assertEqual(call(clients[0], "/api/members/role", "POST", {"userId": viewer["userId"], "role": "editor"}, me["csrf"])[0], 200)
                self.assertEqual(call(clients[1], "/api/ledger", "PUT", {"revision": 1, "data": ledger}, viewer["csrf"])[0], 200)
                self.assertEqual(call(clients[3], "/api/register", "POST", {"privacyAccepted": True, "privacyVersion": "2026-12-16", "username": "emptyjoin", "password": password, "invite": " ", "joinFamily": True})[0], 400)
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
                with server.connect() as db:
                    legacy_salt = "11" * 16
                    db.execute("UPDATE users SET salt=?, password_hash=? WHERE username='owner'", (legacy_salt, server.password_hash("legacy-password-123", legacy_salt)))
                self.assertEqual(call(clients[0], "/api/login", "POST", {"username": "owner", "password": "legacy-password-123"})[0], 200)
                outsider = call(clients[2], "/api/me")[1]
                bootstrap = {"requestId": "bootstrap", "operations": [{"collection": "settings", "id": key, "before": None, "after": value} for key, value in ledger.items() if key not in ("entries", "accounts", "batches", "recurring")]}
                bootstrap_result = call(clients[2], "/api/ledger", "PATCH", bootstrap, outsider["csrf"])
                self.assertEqual(bootstrap_result[0], 200)
                self.assertEqual(bootstrap_result[1]["data"]["entries"], [])
                first = {"id": "first", "member": "owner", "date": "2026-12-04", "name": "超市", "cents": 36800, "type": "expense", "status": "posted", "category": "购物", "source": "微信支付", "external": "wx-1"}
                second = {**first, "id": "second", "name": "咖啡", "external": "wx-2", "cents": 3800}
                me = call(clients[0], "/api/me")[1]
                patch = {"requestId": "request-one", "operations": [{"collection": "entries", "id": "first", "before": None, "after": first}]}
                result = call(clients[0], "/api/ledger", "PATCH", patch, me["csrf"])
                self.assertEqual(result[0], 200)
                self.assertEqual(result[1]["revision"], 3)
                self.assertEqual(call(clients[0], "/api/ledger", "PATCH", patch, me["csrf"])[1], result[1])
                patch2 = {"requestId": "request-two", "operations": [{"collection": "entries", "id": "second", "before": None, "after": second}]}
                self.assertEqual(call(clients[1], "/api/ledger", "PATCH", patch2, viewer["csrf"])[0], 200)
                self.assertEqual(len(call(clients[0], "/api/ledger")[1]["data"]["entries"]), 2)
                duplicate = {**first, "id": "same-order-new-id"}
                dupe_patch = {"requestId": "request-duplicate", "operations": [{"collection": "entries", "id": duplicate["id"], "before": None, "after": duplicate}]}
                self.assertEqual(len(call(clients[0], "/api/ledger", "PATCH", dupe_patch, me["csrf"])[1]["data"]["entries"]), 2)
                update = {"requestId": "request-edit", "operations": [{"collection": "entries", "id": "first", "before": first, "after": {**first, "note": "edited"}}]}
                self.assertEqual(call(clients[0], "/api/ledger", "PATCH", update, me["csrf"])[0], 200)
                update["requestId"] = "request-stale"
                update["operations"][0]["after"]["note"] = "stale"
                self.assertEqual(call(clients[1], "/api/ledger", "PATCH", update, viewer["csrf"])[0], 409)
                delta = call(clients[0], "/api/ledger?since=2")[1]
                self.assertEqual(len(delta["changes"]), 2)
                refund = {**first, "id": "bad-refund", "type": "refund", "cents": 40000, "refundOf": "first", "external": "refund-1"}
                self.assertEqual(call(clients[0], "/api/ledger", "PATCH", {"requestId": "request-refund", "operations": [{"collection": "entries", "id": refund["id"], "before": None, "after": refund}]}, me["csrf"])[0], 400)
                with server.connect() as db:
                    self.assertEqual(db.execute("SELECT count(*) FROM ledger_records WHERE collection='entries'").fetchone()[0], 2)
                    self.assertEqual(db.execute("SELECT count(*) FROM source_records").fetchone()[0], 2)

                rename = {"requestId": "rename-family", "operations": [{"collection": "settings", "id": "preferences", "before": None, "after": {"familyName": "幸福一家", "accountId": "wx"}}]}
                self.assertEqual(call(clients[0], "/api/ledger", "PATCH", rename, me["csrf"])[0], 200)
                self.assertEqual(call(clients[1], "/api/ledger")[1]["data"]["preferences"]["familyName"], "幸福一家")
                with server.connect() as db:
                    self.assertEqual(server.store.state_from_records(db, me["householdId"])["preferences"]["familyName"], "幸福一家")
                rename["requestId"] = "rename-invalid"
                rename["operations"][0]["before"] = {"familyName": "幸福一家", "accountId": "wx"}
                rename["operations"][0]["after"] = {"familyName": "家" * 21}
                self.assertEqual(call(clients[0], "/api/ledger", "PATCH", rename, me["csrf"])[0], 400)

            finally:
                http.shutdown()
                http.server_close()
                thread.join()


if __name__ == "__main__":
    unittest.main()
