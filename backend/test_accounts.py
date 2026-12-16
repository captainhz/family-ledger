"""Lifecycle/privacy/session/logging tests against a temporary HTTP service."""
import contextlib
import importlib.util
import json
from pathlib import Path
import sqlite3
import tempfile
import threading
import unittest
from unittest.mock import patch
import urllib.request
import urllib.error
from http.cookiejar import CookieJar
from http.server import ThreadingHTTPServer
import server
import accounts


def book(member):
    return dict(entries=[dict(id='purchase',name='Synthetic purchase',date='2026-12-16',member=member,cents=5900,type='expense',status='posted',category='Test',source='manual')],accounts=[],batches=[],recurring=[],members=[member],taxonomy=[dict(name='资金转移',active=True,children=[]),dict(name='Test',active=True,children=[])],rules={},budgets={})


class AccountsTest(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.old_path,self.old_origin=server.DB_PATH,server.PUBLIC_ORIGIN
        server.DB_PATH=Path(self.temp.name)/'live.sqlite3'
        server.init_db()
        self.http=ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        self.origin='http://127.0.0.1:'+str(self.http.server_port)
        server.PUBLIC_ORIGIN=self.origin
        self.thread=threading.Thread(target=self.http.serve_forever,daemon=True);self.thread.start()
        self.owner=self.client();self.other=self.client()
    def tearDown(self):
        self.http.shutdown();self.http.server_close();self.thread.join()
        server.DB_PATH,self.old_path=self.old_path,server.DB_PATH
        server.PUBLIC_ORIGIN=self.old_origin
        for handler in server.logging.getLogger('ledger').handlers[:]:
            handler.close();server.logging.getLogger('ledger').removeHandler(handler)
        self.temp.cleanup()
    def client(self):return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(CookieJar()))
    def call(self,client,path,body=None,csrf=None,method=None):
        request=urllib.request.Request(self.origin+path,data=None if body is None else json.dumps(body).encode(),method=method or ('POST' if body is not None else 'GET'),headers={'Content-Type':'application/json','Origin':self.origin,**({'X-CSRF-Token':csrf} if csrf else {})})
        try:
            with client.open(request) as response:return response.status,json.load(response)
        except urllib.error.HTTPError as error:return error.code,json.load(error)
    def register(self,client,name,invite=None):
        body=dict(username=name,password='Aa123456',privacyAccepted=True,privacyVersion=accounts.PRIVACY_VERSION)
        if invite:body.update(invite=invite,joinFamily=True)
        self.assertEqual(self.call(client,'/api/register',body)[0],200)
        return self.call(client,'/api/me')[1]
    def family(self):
        owner=self.register(self.owner,'owner')
        invite=self.call(self.owner,'/api/invites',{'role':'editor'},owner['csrf'])[1]['code']
        other=self.register(self.other,'member',invite)
        return owner,other
    def test_consent_and_transfer_leave_rejoin_removal(self):
        self.assertEqual(self.call(self.owner,'/api/register',dict(username='owner',password='Aa123456'))[0],400)
        owner,other=self.family()
        self.assertEqual(self.call(self.other,'/api/members/remove',dict(userId=owner['userId'],password='Aa123456'),other['csrf'])[0],403)
        self.assertEqual(self.call(self.owner,'/api/members/remove',dict(userId=other['userId'],password='wrong'),owner['csrf'])[0],400)
        self.assertEqual(self.call(self.owner,'/api/family/leave',dict(password='Aa123456'),owner['csrf'])[0],409)
        self.assertEqual(self.call(self.owner,'/api/members/transfer',dict(userId=other['userId'],password='Aa123456'),owner['csrf'])[0],200)
        self.assertEqual(self.call(self.owner,'/api/me')[1]['role'],'editor')
        self.assertEqual(self.call(self.owner,'/api/family/leave',dict(password='Aa123456'),owner['csrf'])[0],200)
        self.assertEqual(self.call(self.owner,'/api/me')[0],401)
        self.assertEqual(self.call(self.owner,'/api/login',dict(username='owner',password='Aa123456'))[0],200)
        detached=self.call(self.owner,'/api/me')[1];self.assertTrue(detached['needsFamily'])
        self.assertEqual(self.call(self.owner,'/api/ledger')[0],403)
        self.assertEqual(self.call(self.owner,'/api/family/create',dict(name='New family'),detached['csrf'])[0],200)
        fresh=self.call(self.owner,'/api/me')[1];self.assertNotEqual(fresh['householdId'],owner['householdId'])
        invite=self.call(self.other,'/api/invites',dict(role='editor'),other['csrf'])[1]['code']
        third=self.client();third_me=self.register(third,'third',invite)
        self.assertEqual(self.call(self.other,'/api/members/remove',dict(userId=fresh['userId'],password='Aa123456'),other['csrf'])[0],400)
        self.assertEqual(self.call(self.other,'/api/members/remove',dict(userId=third_me['userId'],password='Aa123456'),other['csrf'])[0],200)
        self.assertEqual(self.call(third,'/api/me')[0],401)
    def test_password_and_bound_wechat_recovery_revoke_sessions(self):
        owner=self.register(self.owner,'owner');second=self.client()
        self.assertEqual(self.call(second,'/api/login',dict(username='owner',password='Aa123456'))[0],200)
        self.assertEqual(self.call(self.owner,'/api/account/password',dict(password='Aa123456',newPassword='Bb123456'),owner['csrf'])[0],200)
        self.assertEqual(self.call(second,'/api/me')[1]['code'],'session_expired')
        self.assertEqual(self.call(self.owner,'/api/login',dict(username='owner',password='Aa123456'))[0],401)
        self.assertEqual(self.call(self.owner,'/api/login',dict(username='owner',password='Bb123456'))[0],200)
        owner=self.call(self.owner,'/api/me')[1]
        with patch.object(server.wechat_auth,'exchange',return_value=('wx-test','bound-openid')):
            self.assertEqual(self.call(self.owner,'/api/wechat/bind',dict(password='Bb123456',code='bind-once'),owner['csrf'])[0],200)
            self.assertEqual(self.call(second,'/api/account/recover-wechat',dict(code='recover-once',newPassword='Cc123456'))[0],200)
            self.assertEqual(self.call(self.owner,'/api/me')[0],401)
            self.assertEqual(self.call(second,'/api/account/recover-wechat',dict(code='recover-once',newPassword='Dd123456'))[0],401)
        self.assertEqual(self.call(self.owner,'/api/login',dict(username='owner',password='Cc123456'))[0],200)
    def test_shared_close_anonymizes_and_old_restore_cannot_revive(self):
        owner,other=self.family();data=book('owner')
        self.assertEqual(self.call(self.owner,'/api/ledger',dict(revision=0,data=data),owner['csrf'],method='PUT')[0],200)
        old=Path(self.temp.name)/'before.sqlite3'
        with server.connect() as source,sqlite3.connect(old) as target:source.backup(target)
        self.assertEqual(self.call(self.owner,'/api/members/transfer',dict(userId=other['userId'],password='Aa123456'),owner['csrf'])[0],200)
        self.assertEqual(self.call(self.owner,'/api/account/close',dict(password='Aa123456',confirmation='确认注销'),owner['csrf'])[0],200)
        shared=self.call(self.other,'/api/ledger')[1]['data'];self.assertEqual(shared['entries'][0]['cents'],5900);self.assertNotEqual(shared['entries'][0]['member'],'owner')
        self.assertEqual(self.call(self.owner,'/api/login',dict(username='owner',password='Aa123456'))[0],401)
        journal=server.DB_PATH.parent/'deletions.jsonl';events=[json.loads(x) for x in journal.read_text().splitlines()];self.assertEqual(len(events),1)
        with sqlite3.connect(old) as restored:
            restored.row_factory=sqlite3.Row;accounts.init_schema(restored)
            self.assertEqual(accounts.replay_deletions(restored,journal),1)
            self.assertFalse(restored.execute('SELECT 1 FROM users WHERE id=?',(owner['userId'],)).fetchone())
            self.assertEqual(accounts.replay_deletions(restored,journal),0)
            self.assertEqual(restored.execute("SELECT user_id FROM memberships WHERE role='owner'").fetchone()[0],other['userId'])
    def test_sole_owner_close_needs_explicit_family_delete(self):
        owner=self.register(self.owner,'owner')
        body=dict(password='Aa123456',confirmation='确认注销')
        self.assertEqual(self.call(self.owner,'/api/account/close',body,owner['csrf'])[0],409)
        body['deleteSoleFamily']=True
        self.assertEqual(self.call(self.owner,'/api/account/close',body,owner['csrf'])[0],200)
        with server.connect() as db:self.assertFalse(db.execute('SELECT 1 FROM households').fetchone())
    def test_logs_are_bounded_and_values_never_logged(self):
        server.configure_logs()
        self.call(self.owner,'/api/login?secret=DO_NOT_LOG',dict(username='DO_NOT_LOG',password='DO_NOT_LOG'))
        self.call(self.owner,'/api/DO_NOT_LOG')
        text=(server.DB_PATH.parent/'logs/service.jsonl').read_text()
        self.assertNotIn('DO_NOT_LOG',text);self.assertIn('/api/unknown',text)
        record=json.loads(text.splitlines()[0]);self.assertEqual(record['status'],401);self.assertIn('requestId',record)
        handler=server.logging.getLogger('ledger').handlers[0];self.assertEqual(handler.maxBytes,1024*1024);self.assertEqual(handler.backupCount,2)

    def test_role_checks_are_serialized_with_owner_transfer(self):
        owner,other=self.family()
        invite=self.call(self.owner,'/api/invites',{'role':'editor'},owner['csrf'])[1]['code']
        third=self.client();target=self.register(third,'third',invite)
        entered=threading.Event();release=threading.Event();result=[]
        original=server.Handler.body
        def paused(handler):
            if handler.path=='/api/members/role':
                entered.set();self.assertTrue(release.wait(5))
            return original(handler)
        with patch.object(server.Handler,'body',paused):
            worker=threading.Thread(target=lambda:result.append(self.call(self.owner,'/api/members/role',dict(userId=target['userId'],role='viewer'),owner['csrf'])))
            worker.start();self.assertTrue(entered.wait(5))
            # The request already owns the write transaction: a concurrent transfer
            # must wait, so cached owner permission can never outlive a transfer.
            with server.connect() as db:
                db.execute('PRAGMA busy_timeout=30')
                with self.assertRaises(sqlite3.OperationalError):
                    db.execute('BEGIN IMMEDIATE')
            release.set();worker.join(5)
        self.assertEqual(result[0][0],200)
        self.assertEqual(self.call(self.owner,'/api/members/transfer',dict(userId=other['userId'],password='Aa123456'),owner['csrf'])[0],200)
        self.assertEqual(self.call(self.owner,'/api/members/role',dict(userId=target['userId'],role='editor'),owner['csrf'])[0],403)


if __name__=='__main__':unittest.main()
