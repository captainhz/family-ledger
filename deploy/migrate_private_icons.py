"""Move a verified private icon seed to matching households. Never ship the seed.

Run against a deployment backup-protected database before releasing clean clients.
No names, account IDs or assignments are printed. Existing manual choices win.
"""
import argparse
import json
from pathlib import Path
import sqlite3
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'backend'))
import store


def migrate(db, seed, apply=False):
    if seed.get('format') != 1 or not isinstance(seed.get('keys'), list) or not 1 <= len(seed['keys']) <= 2000:
        raise ValueError('Invalid private seed')
    expected = set(seed['keys'])
    if len(expected) != len(seed['keys']):
        raise ValueError('Duplicate category paths in seed')
    changed = 0
    for row in db.execute('SELECT id,revision FROM households').fetchall():
        data = store.state_from_records(db, row['id'])
        if not data:
            continue
        actual = set()
        for parent in data.get('taxonomy', []):
            actual.add(json.dumps([parent['name'], ''], ensure_ascii=False, separators=(',', ':')))
            for child in parent.get('children', []):
                actual.add(json.dumps([parent['name'], child['name']], ensure_ascii=False, separators=(',', ':')))
        if not expected.issubset(actual):
            continue
        preferences = data.setdefault('preferences', {})
        if preferences.get('privateIconMigration') == 1:
            continue
        prior_classic = preferences.get('categoryIcons', {})
        for field, source in (('categoryIcons', 'classic'), ('kimiCategoryIcons', 'kimi'), ('kimiCategoryTones', 'tones')):
            old = preferences.get(field, {})
            if not isinstance(old, dict):
                raise ValueError('Invalid icon preferences; refusing migration')
            defaults = {key: value for key, value in seed[source].items() if key in actual}
            if field == 'kimiCategoryIcons':
                defaults.update({key: seed.get('legacy', {})[value] for key, value in prior_classic.items() if key in actual and value in seed.get('legacy', {})})
            preferences[field] = {**defaults, **old}
        preferences['privateIconMigration'] = 1
        if apply:
            store.persist(db, row['id'], data, row['revision'] + 1)
        changed += 1
    return changed


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--database', type=Path, required=True)
    parser.add_argument('--seed', type=Path, required=True)
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    if not args.database.is_file():
        raise SystemExit('Database missing; refusing to create an empty database')
    seed = json.loads(args.seed.read_text())
    with sqlite3.connect(args.database) as db:
        db.row_factory = sqlite3.Row
        db.execute('BEGIN IMMEDIATE')
        changed = migrate(db, seed, args.apply)
        if args.apply and not changed:
            complete = any(json.loads(row[0]).get('privateIconMigration') == 1 for row in db.execute("SELECT data FROM ledger_records WHERE collection='settings' AND id='preferences'"))
            if not complete:
                raise RuntimeError('Verified categories do not match; refusing release without icon preservation')
        if not args.apply:
            db.rollback()
    print('PRIVATE_ICON_MIGRATION ' + ('APPLIED' if args.apply else 'PLAN') + '; matched_households=' + str(changed))
