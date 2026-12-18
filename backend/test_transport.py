"""Compact bootstrap preserves images, retries and household isolation."""
import copy
import json
import sqlite3
import urllib.request
import urllib.error
import unittest
import test_accounts as fixtures
import server
import transport

class TransportTest(unittest.TestCase):
    setUp=fixtures.AccountsTest.setUp
    tearDown=fixtures.AccountsTest.tearDown
    client=fixtures.AccountsTest.client
    register=fixtures.AccountsTest.register
    def call(self,client,path,body=None,csrf=None,method=None,compact=False):
        request=urllib.request.Request(self.origin+path,data=None if body is None else json.dumps(body).encode(),method=method or ('POST' if body is not None else 'GET'),headers={'Content-Type':'application/json','Origin':self.origin,**({'X-CSRF-Token':csrf} if csrf else {}),**({'X-Ledger-Transport':'compact-v1'} if compact else {})})
        try:
            with client.open(request) as response:return response.status,json.load(response)
        except urllib.error.HTTPError as error:return error.code,json.load(error)
    def test_bootstrap_compact_preservation_lazy_fetch_and_retry(self):
        owner=self.register(self.owner,'owner');state=fixtures.book('owner')
        image='data:image/jpeg;base64,'+'a'*400000
        state['entries'][0]['evidence']=image
        self.assertEqual(self.call(self.owner,'/api/ledger',dict(revision=0,data=state),owner['csrf'],'PUT')[0],200)
        status,boot=self.call(self.owner,'/api/login',dict(username='owner',password='Aa123456',bootstrap=True),compact=True)
        self.assertEqual(status,200);self.assertEqual(boot['user']['userId'],owner['userId'])
        light=boot['ledger']['data'];ref=light['entries'][0]['evidence'];self.assertTrue(ref.startswith(transport.PREFIX))
        self.assertLess(len(json.dumps(boot)),len(image)//20)
        owner=boot['user'];csrf=owner['csrf']
        self.assertEqual(self.call(self.owner,'/api/evidence?ref='+ref)[1]['evidence'],image)
        before=copy.deepcopy(light['entries'][0]);after={**before,'note':'Edited without downloading screenshot'}
        body=dict(requestId='compact-retry',operations=[dict(collection='entries',id=before['id'],before=before,after=after)])
        self.assertEqual(self.call(self.owner,'/api/ledger',body,csrf,'PATCH',True)[0],200)
        full=self.call(self.owner,'/api/ledger')[1];self.assertEqual(full['data']['entries'][0]['evidence'],image)
        self.assertEqual(self.call(self.owner,'/api/ledger?since=1',compact=True)[1]['changes'][0]['after']['evidence'],ref)
        # Explicit deletion remains explicit and does not drop other image references.
        without={**after};without.pop('evidence')
        remove=dict(requestId='remove-image',operations=[dict(collection='entries',id=before['id'],before=after,after=without)])
        self.assertEqual(self.call(self.owner,'/api/ledger',remove,csrf,'PATCH',True)[0],200)
        self.assertEqual(self.call(self.owner,'/api/evidence?ref='+ref)[0],404)
        replay=self.call(self.owner,'/api/ledger',body,csrf,'PATCH',True)
        self.assertEqual(replay[0],200);self.assertNotIn('evidence',replay[1]['data']['entries'][0]);self.assertEqual(replay[1]['committedRevision'],2)
        unknown=dict(requestId='unknown-image',operations=[dict(collection='entries',id=before['id'],before=without,after={**without,'evidence':ref})])
        self.assertEqual(self.call(self.owner,'/api/ledger',unknown,csrf,'PATCH',True)[0],400)
        self.assertEqual(self.call(self.owner,'/api/ledger')[1]['revision'],3)
    def test_reference_cross_family_and_auth_boundaries(self):
        owner=self.register(self.owner,'owner');state=fixtures.book('owner');image='data:image/png;base64,AAAA';state['entries'][0]['evidence']=image
        self.call(self.owner,'/api/ledger',dict(revision=0,data=state),owner['csrf'],'PUT')
        other=self.register(self.other,'other');ref=transport.reference(image)
        self.assertEqual(self.call(self.other,'/api/evidence?ref='+ref)[0],404)
        self.assertEqual(self.call(self.client(),'/api/evidence?ref='+ref)[0],401)
        bad=fixtures.book('other');bad['entries'][0]['evidence']=ref
        self.assertEqual(self.call(self.other,'/api/ledger',dict(revision=0,data=bad),other['csrf'],'PUT',True)[0],409)
        value={'entries':[{'linked':[{'evidence':image}],'orderEvidence':[{'evidence':image}]}]}
        self.assertEqual(transport.expand(transport.compact(value),transport.evidence_index(value)),value)

if __name__=='__main__':unittest.main()
