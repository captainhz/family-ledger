"""Phase-one storage/security migration tests. Synthetic data, no production IO."""
import copy
import importlib.util
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

import server
import store

spec = importlib.util.spec_from_file_location('icon_migration', Path(__file__).resolve().parent.parent / 'deploy/migrate_private_icons.py')
icons = importlib.util.module_from_spec(spec)
spec.loader.exec_module(icons)


def ledger():
    return dict(entries=[], accounts=[], batches=[], recurring=[], taxonomy=[dict(name='资金转移', active=True, children=[]), dict(name='Synthetic', active=True, children=[dict(name='Child', active=True)])], members=['owner'], rules={}, budgets={}, preferences={})


class PhaseOne(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.previous = server.DB_PATH
        server.DB_PATH = Path(self.temp.name) / 'audit.sqlite3'
        server.init_db()
        with server.connect() as db:
            db.execute("INSERT INTO households VALUES('home','Synthetic',NULL,0)")
            store.persist(db, 'home', ledger(), 0)

    def tearDown(self):
        server.DB_PATH = self.previous
        self.temp.cleanup()

    def handler(self, body):
        h = object.__new__(server.Handler)
        h.command, h.path = 'PATCH', '/api/ledger'
        h.body = lambda: body
        h.auth = lambda db, mutation, **kwargs: dict(id='user', username='owner', role='owner', household_id='home')
        return h

    def submit(self, body):
        with server.connect() as db:
            return self.handler(body).route(db)[0]

    def test_compaction_and_old_request_cannot_resurrect(self):
        entry = dict(id='purchase', name='Synthetic', date='2026-12-15', member='owner', cents=100, type='expense', status='posted', category='Synthetic', source='manual')
        add = dict(requestId='add', operations=[dict(collection='entries', id='purchase', before=None, after=entry)])
        first = self.submit(add)
        # Migrate a genuine legacy receipt containing a large full snapshot.
        with server.connect() as db:
            old = dict(revision=1, data={**ledger(), 'private_blob': 'X' * 60000})
            db.execute('UPDATE sync_requests SET result=?', (json.dumps(old),))
            store.compact_receipts(db)
            self.assertLess(len(db.execute('SELECT result FROM sync_requests').fetchone()[0]), 128)
        delete = dict(requestId='delete', operations=[dict(collection='entries', id='purchase', before=entry, after=None)])
        self.submit(delete)
        replay = self.submit(add)
        self.assertEqual(replay['data']['entries'], [])
        self.assertEqual(replay['revision'], 2)
        self.assertEqual(replay['committedRevision'], first['revision'])
        changed = copy.deepcopy(add)
        changed['operations'][0]['after']['cents'] = 999
        with self.assertRaises(server.APIError) as error:
            self.submit(changed)
        self.assertEqual(error.exception.status, 409)
        with server.connect() as db:
            self.assertEqual(db.execute('SELECT count(*) FROM sync_requests').fetchone()[0], 2)
            self.assertLess(db.execute('SELECT sum(length(result)) FROM sync_requests').fetchone()[0], 256)

    def test_compaction_is_idempotent_and_rolls_back_on_corruption(self):
        with server.connect() as db:
            db.execute('INSERT INTO sync_requests VALUES(?,?,?,?,?)', ('home', 'user', 'one', 'hash', json.dumps({'revision': 1, 'data': {'private': 'synthetic'}})))
            db.execute('INSERT INTO sync_requests VALUES(?,?,?,?,?)', ('home', 'user', 'bad', 'hash', '{"revision":"invalid"}'))
        with self.assertRaises(ValueError):
            with server.connect() as db:
                store.compact_receipts(db)
        with server.connect() as db:
            original = json.loads(db.execute("SELECT result FROM sync_requests WHERE request_id='one'").fetchone()[0])
            self.assertIn('data', original)
            db.execute("DELETE FROM sync_requests WHERE request_id='bad'")
            store.compact_receipts(db)
            first = db.execute("SELECT result FROM sync_requests").fetchone()[0]
            store.compact_receipts(db)
            self.assertEqual(first, db.execute("SELECT result FROM sync_requests").fetchone()[0])

    def test_100_saves_keep_small_receipts(self):
        before = {}
        for i in range(100):
            after = dict(sequence=i, syntheticPadding='X' * 30000)
            self.submit(dict(requestId='save'+str(i), operations=[dict(collection='settings', id='preferences', before=before, after=after)]))
            before = after
        with server.connect() as db:
            total = db.execute('SELECT sum(length(result)) FROM sync_requests').fetchone()[0]
            self.assertLess(total, 16000)
            self.assertEqual(db.execute('SELECT count(*) FROM sync_requests').fetchone()[0], 100)

    def test_all_sensitive_routes_with_query_are_limited(self):
        for route in ['/api/register', '/api/login', '/api/wechat/login', '/api/wechat/bind', '/api/wechat/unbind']:
            for suffix in ['', '?audit=1']:
                h = object.__new__(server.Handler)
                h.command, h.path = 'POST', route + suffix
                h.headers = {'Origin': server.PUBLIC_ORIGIN}
                h.route = lambda db: ({'ok': True}, None)
                h.response = lambda *args: None
                with patch.object(h, 'rate_limit') as limit:
                    h.handle_api()
                    self.assertEqual(limit.call_count, 1)

    def test_private_seed_only_matches_its_household_and_preserves_choices(self):
        key = json.dumps(['Synthetic', 'Child'], separators=(',', ':'))
        seed = dict(format=1, keys=[key], classic={key:'🧸'}, kimi={key:'toy'}, tones={key:'baby'})
        with server.connect() as db:
            data = store.state_from_records(db, 'home')
            data['preferences']['kimiCategoryIcons'] = {key:'book'}
            store.persist(db, 'home', data, 1)
            db.execute("INSERT INTO households VALUES('other','Other',NULL,0)")
            other = ledger(); other['taxonomy'] = [dict(name='资金转移', active=True, children=[])]
            store.persist(db, 'other', other, 0)
            self.assertEqual(icons.migrate(db, seed, True), 1)
            self.assertEqual(icons.migrate(db, seed, True), 0)
            current = store.state_from_records(db, 'home')
            self.assertEqual(current['preferences']['kimiCategoryIcons'][key], 'book')
            self.assertEqual(current['preferences']['categoryIcons'][key], '🧸')
            self.assertNotIn('privateIconMigration', store.state_from_records(db, 'other')['preferences'])


if __name__ == '__main__':
    unittest.main()
