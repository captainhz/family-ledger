"""Real HTTP/SQLite security tests; WeChat exchange is mocked, no live credentials."""
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch
import urllib.request
import urllib.error
from http.cookiejar import CookieJar
from http.server import ThreadingHTTPServer

spec = importlib.util.spec_from_file_location('wechat_test_server', Path(__file__).with_name('server.py'))
server = importlib.util.module_from_spec(spec)
spec.loader.exec_module(server)


class WeChatAuthTest(unittest.TestCase):
    def test_binding_login_conflicts_revocation_and_replay(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, {'LEDGER_WECHAT_APPID': 'wx0123456789abcdef', 'LEDGER_WECHAT_APPSECRET': 'private-test-only'}):
            server.DB_PATH = Path(folder) / 'test.sqlite3'
            server.init_db()
            http = ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
            origin = 'http://127.0.0.1:' + str(http.server_port)
            server.PUBLIC_ORIGIN = origin
            thread = threading.Thread(target=http.serve_forever, daemon=True)
            thread.start()
            a,b,phone = [urllib.request.build_opener(urllib.request.HTTPCookieProcessor(CookieJar())) for _ in range(3)]
            def call(client, path, body=None, csrf=None):
                headers = {'Origin': origin, 'Content-Type': 'application/json'}
                if csrf: headers['X-CSRF-Token'] = csrf
                request = urllib.request.Request(origin+'/api/'+path, data=json.dumps(body).encode() if body is not None else None, headers=headers)
                try:
                    with client.open(request) as response: return response.status,json.load(response)
                except urllib.error.HTTPError as error: return error.code,json.load(error)
            def exchange(code):
                if code == 'invalid': raise server.wechat_auth.WeChatError(401, 'invalid code')
                return 'wx0123456789abcdef', ('other-openid' if code.startswith('other') else 'same-openid')
            try:
                self.assertEqual(call(phone,'wechat/status')[1], {'enabled':True})
                with patch.object(server.wechat_auth,'exchange',side_effect=exchange):
                    self.assertEqual(call(phone,'wechat/login',{'code':'unbound'})[1],{'needsBinding':True})
                    self.assertEqual(call(a,'register',{'privacyAccepted':True,'privacyVersion':'2026-12-16','username':'owner','password':'Aa123456'})[0],200)
                    csrf=call(a,'me')[1]['csrf']
                    self.assertEqual(call(a,'wechat/bind',{'code':'bind1','password':'Aa123456'})[0],403)
                    self.assertEqual(call(a,'wechat/bind',{'code':'bind1','password':'wrong'},csrf)[0],401)
                    self.assertEqual(call(a,'wechat/bind',{'code':'bind1','password':'Aa123456'},csrf)[0],200)
                    self.assertTrue(call(a,'me')[1]['wechatBound'])
                    self.assertEqual(call(phone,'wechat/login',{'code':'phone1'})[0],200)
                    me=call(phone,'me')[1];self.assertEqual(me['username'],'owner')
                    self.assertNotIn('openid',str(me));self.assertNotIn('private-test-only',str(me))
                    self.assertEqual(call(phone,'wechat/login',{'code':'phone1'})[0],401)
                    self.assertEqual(call(phone,'wechat/login',{'code':'invalid'})[0],401)
                    self.assertEqual(call(b,'register',{'privacyAccepted':True,'privacyVersion':'2026-12-16','username':'second','password':'Aa123456'})[0],200)
                    csrf_b=call(b,'me')[1]['csrf']
                    self.assertEqual(call(b,'wechat/bind',{'code':'conflict','password':'Aa123456'},csrf_b)[0],409)
                    self.assertEqual(call(a,'wechat/bind',{'code':'other-bind','password':'Aa123456'},csrf)[0],409)
                    self.assertEqual(call(a,'wechat/unbind',{'password':'Aa123456'},csrf)[0],200)
                    self.assertEqual(call(phone,'me')[0],401)
                    self.assertEqual(call(a,'me')[0],401)
                    self.assertEqual(call(phone,'wechat/login',{'code':'after-unbind'})[1],{'needsBinding':True})
            finally:
                http.shutdown();http.server_close();thread.join()

    def test_invited_wechat_member_and_removal(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, {'LEDGER_WECHAT_APPID': 'wx0123456789abcdef', 'LEDGER_WECHAT_APPSECRET': 'private-test-only'}):
            server.DB_PATH = Path(folder) / 'test.sqlite3'
            server.init_db()
            http = ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
            origin = 'http://127.0.0.1:' + str(http.server_port)
            server.PUBLIC_ORIGIN = origin
            thread = threading.Thread(target=http.serve_forever, daemon=True)
            thread.start()
            owner, member, stranger = [urllib.request.build_opener(urllib.request.HTTPCookieProcessor(CookieJar())) for _ in range(3)]
            def call(client, path, body=None, csrf=None):
                headers = {'Origin': origin, 'Content-Type': 'application/json'}
                if csrf: headers['X-CSRF-Token'] = csrf
                req = urllib.request.Request(origin+'/api/'+path, data=json.dumps(body).encode() if body is not None else None, headers=headers)
                try:
                    with client.open(req) as response: return response.status, json.load(response)
                except urllib.error.HTTPError as error: return error.code, json.load(error)
            def exchange(code):
                return 'wx0123456789abcdef', code.split(':')[0]
            try:
                with patch.object(server.wechat_auth, 'exchange', side_effect=exchange):
                    registration = dict(privacyAccepted=True, privacyVersion='2026-12-16', password='Aa123456')
                    self.assertEqual(call(owner, 'register', dict(registration, username='creator'))[0], 200)
                    creator = call(owner, 'me')[1]
                    csrf = creator['csrf']
                    invite = call(owner, 'invites', {'role':'editor'}, csrf)[1]['code']
                    self.assertEqual(call(member, 'wechat/login', {'code':'family:1', 'invite':invite})[0], 400)
                    join = dict(code='family:2', invite=invite, privacyAccepted=True, privacyVersion='2026-12-16', nickname='家人小明', avatar='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==', bootstrap=True)
                    status, result = call(member, 'wechat/login', join)
                    self.assertEqual(status, 200, result)
                    me = result['user']
                    self.assertTrue(me['passwordless'])
                    self.assertTrue(me['wechatBound'])
                    self.assertEqual(me['username'], '家人小明')
                    self.assertEqual(me['avatar'], join['avatar'])
                    self.assertEqual(next(u for u in call(owner,'me')[1]['roster'] if u['id']==me['userId'])['avatar'],join['avatar'])
                    self.assertEqual(me['householdId'], creator['householdId'])
                    self.assertIn('ledger', result)
                    self.assertNotIn('openid', str(result))
                    self.assertEqual(call(stranger,'wechat/login',dict(join,code='stranger:1'))[0],400)
                    self.assertEqual(call(member,'wechat/login',dict(join,code='family:retry'))[0],200)
                    self.assertEqual(call(stranger,'register',dict(registration,username='otherfamily'))[0],200)
                    other_csrf=call(stranger,'me')[1]['csrf']
                    other_invite=call(stranger,'invites',{'role':'editor'},other_csrf)[1]['code']
                    self.assertEqual(call(member,'wechat/login',dict(join,code='family:other',invite=other_invite))[0],409)
                    self.assertEqual(call(member,'wechat/login',{'code':'family:3'})[0],200)
                    me = call(member,'me')[1]
                    self.assertEqual(call(member,'members/remove',{'userId':creator['userId'],'code':'family:4'},me['csrf'])[0],403)
                    self.assertEqual(call(owner,'wechat/bind',{'code':'creator:1','password':'Aa123456'},csrf)[0],200)
                    self.assertEqual(call(owner,'members/remove',{'userId':me['userId'],'code':'stranger:remove'},csrf)[0],403)
                    self.assertEqual(call(owner,'members/remove',{'userId':me['userId'],'code':'creator:2'},csrf)[0],200)
                    self.assertEqual(call(member,'me')[0],401)
                    self.assertEqual(call(member,'wechat/login',dict(join,code='family:removed'))[0],400)
                    self.assertEqual(call(member,'wechat/login',{'code':'family:5'})[0],200)
                    detached = call(member,'me')[1]
                    self.assertTrue(detached['needsFamily'])
                    self.assertEqual(call(member,'ledger')[0],403)
                    self.assertEqual(call(member,'account/password',{'code':'stranger:2','newPassword':'Bb123456'},detached['csrf'])[0],403)
                    self.assertEqual(call(member,'account/password',{'code':'family:6','newPassword':'Bb123456'},detached['csrf'])[0],200)
                    self.assertEqual(call(member,'login',{'username':'家人小明','password':'Bb123456'})[0],200)
                    self.assertFalse(call(member,'me')[1]['passwordless'])
                    self.assertEqual(len(call(owner,'me')[1]['roster']),1)
            finally:
                http.shutdown(); http.server_close(); thread.join()

    def test_disabled_and_upstream_failure(self):
        auth=server.wechat_auth
        with patch.dict(os.environ, {'LEDGER_WECHAT_APPID':'', 'LEDGER_WECHAT_APPSECRET':''}):
            self.assertFalse(auth.enabled())
            with self.assertRaises(auth.WeChatError) as result: auth.exchange('valid-code')
            self.assertEqual(result.exception.status,503)
        with patch.dict(os.environ, {'LEDGER_WECHAT_APPID':'wx0123456789abcdef','LEDGER_WECHAT_APPSECRET':'never-echo'}):
            with patch.object(auth.urllib.request,'build_opener',side_effect=OSError('never-echo')):
                with self.assertRaises(auth.WeChatError) as result:auth.exchange('code')
                self.assertNotIn('never-echo',result.exception.message)
            with self.assertRaises(auth.WeChatError):auth.exchange({'openid':'spoofed'})

if __name__=='__main__':unittest.main()
