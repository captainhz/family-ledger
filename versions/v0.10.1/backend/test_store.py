import base64
import copy
import io
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest
import zipfile
import store
import files


def ledger():
    return {'entries': [], 'accounts': [], 'batches': [], 'recurring': [], 'members': ['我'], 'taxonomy': [], 'rules': {}, 'budgets': {}}


def entry(identifier, external='order-1'):
    return {'id': identifier, 'name': '超市', 'member': '我', 'source': '微信支付', 'card': '1234', 'external': external,
            'date': '2026-12-04', 'type': 'expense', 'status': 'posted', 'cents': 36800, 'category': '日用购物', 'accountId': 'card'}


class StoreTest(unittest.TestCase):
    def test_disjoint_merge_and_conflict(self):
        first, second = entry('first'), entry('second', 'order-2')
        current = {**ledger(), 'entries': [first, second]}
        edited1, edited2 = {**first, 'note': 'A'}, {**second, 'note': 'B'}
        current = store.merge_records(current, [{'collection': 'entries', 'id': 'first', 'before': first, 'after': edited1}])
        current = store.merge_records(current, [{'collection': 'entries', 'id': 'second', 'before': second, 'after': edited2}])
        self.assertEqual([x['note'] for x in current['entries']], ['A', 'B'])
        with self.assertRaises(store.Conflict):
            store.merge_records(current, [{'collection': 'entries', 'id': 'first', 'before': first, 'after': {**first, 'note': 'stale'}}])
        current['entries'].append(entry('duplicate'))
        self.assertEqual(len(store.deduplicate(current)['entries']), 2)
        current['entries'][-1]['cents'] = 99
        with self.assertRaises(store.Conflict):
            store.deduplicate(current)

    def test_postings_refunds_and_persistence(self):
        with tempfile.TemporaryDirectory() as directory:
            db = sqlite3.connect(Path(directory) / 'test.sqlite3')
            db.row_factory = sqlite3.Row
            db.execute('CREATE TABLE households(id TEXT PRIMARY KEY,data TEXT,revision INTEGER)')
            db.execute("INSERT INTO households VALUES('family',NULL,0)")
            store.init_store(db)
            original = entry('purchase')
            refund = {**entry('refund', 'refund-order'), 'type': 'refund', 'refundOf': 'purchase', 'cents': 6800}
            transfer = {**entry('repayment', 'repay-order'), 'type': 'transfer', 'accountId': 'bank', 'toAccountId': 'card', 'cents': 36800}
            data = {**ledger(), 'entries': [original, refund, transfer]}
            store.persist(db, 'family', data, 1)
            db.commit()
            self.assertEqual(sorted(store.state_from_records(db, 'family')['entries'],key=lambda t:t['id']), sorted(data['entries'],key=lambda t:t['id']))
            card = db.execute("SELECT sum(cents) FROM account_postings WHERE account_id='card'").fetchone()[0]
            self.assertEqual(card, 6800)
            self.assertEqual(db.execute('SELECT count(*) FROM source_records').fetchone()[0], 3)
            data['entries'].append({**refund, 'id': 'over-refund', 'cents': 30001})
            with self.assertRaises(ValueError):
                store.persist(db, 'family', data, 2)
            self.assertEqual(sorted(store.state_from_records(db, 'family')['entries'],key=lambda t:t['id']), sorted([original, refund, transfer],key=lambda t:t['id']))
            db.close()

    def test_snapshot_migration(self):
        db = sqlite3.connect(':memory:')
        db.row_factory = sqlite3.Row
        db.execute('CREATE TABLE households(id TEXT PRIMARY KEY,data TEXT,revision INTEGER)')
        data = {**ledger(), 'entries': [entry('old')]}
        db.execute('INSERT INTO households VALUES(?,?,?)', ('legacy', json.dumps(data), 4))
        store.init_store(db)
        store.migrate(db)
        store.migrate(db)
        self.assertEqual(store.state_from_records(db, 'legacy'), data)
        self.assertEqual(db.execute('SELECT revision FROM households').fetchone()[0], 4)

    def test_xlsx_zip_and_limits(self):
        stream = io.BytesIO()
        with zipfile.ZipFile(stream, 'w') as archive:
            archive.writestr('xl/worksheets/sheet1.xml', '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row><c r="A1" t="inlineStr"><is><t>交易时间</t></is></c><c r="B1" t="inlineStr"><is><t>金额</t></is></c></row><row><c r="A2" t="inlineStr"><is><t>2026-12-04</t></is></c><c r="B2"><v>368.00</v></c></row></sheetData></worksheet>')
        text = files.parse_file({'name': 'bill.xlsx', 'content': base64.b64encode(stream.getvalue()).decode()})['text']
        self.assertIn('交易时间,金额', text)
        self.assertIn('2026-12-04,368.00', text)
        stream = io.BytesIO()
        with zipfile.ZipFile(stream, 'w') as archive:
            archive.writestr('账单.csv', '日期,商户,金额\n2026-12-04,超市,368'.encode('gb18030'))
        result = files.parse_file({'name': 'bill.zip', 'content': base64.b64encode(stream.getvalue()).decode()})
        self.assertIn('超市', result['text'])
        stream = io.BytesIO()
        with zipfile.ZipFile(stream, 'w', zipfile.ZIP_DEFLATED) as archive:
            archive.writestr('large.csv', b'0' * (files.LIMIT + 1))
        with self.assertRaises(ValueError):
            files.parse_file({'name': 'bomb.zip', 'content': base64.b64encode(stream.getvalue()).decode()})


if __name__ == '__main__':
    unittest.main()
