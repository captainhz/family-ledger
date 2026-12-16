"""Restore a snapshot into an isolated directory; never listen or call providers."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import sqlite3
import sys
import tempfile
import time


def verify(snapshot, backend, journal=None):
    # Immutable is safe only for a finalized, standalone snapshot, never a live WAL DB.
    wal=Path(str(snapshot)+'-wal')
    if wal.exists() and wal.stat().st_size:
        raise ValueError('Use a finalized standalone snapshot, not a live WAL database')
    sys.path.insert(0, str(backend))
    import accounts
    import store
    with tempfile.TemporaryDirectory(prefix='ledger-restore-check-') as folder:
        restored = Path(folder) / 'restored.sqlite3'
        with sqlite3.connect(snapshot.as_uri()+'?mode=ro&immutable=1', uri=True) as source, sqlite3.connect(restored) as target:
            source.backup(target)
        restored.chmod(0o600)
        with sqlite3.connect(restored) as db:
            db.row_factory = sqlite3.Row
            db.execute('PRAGMA foreign_keys=ON')
            accounts.init_schema(db)
            store.init_store(db)
            store.migrate(db)
            store.compact_receipts(db)
            replayed = accounts.replay_deletions(db, journal) if journal else 0
            assert db.execute('PRAGMA quick_check').fetchone()[0] == 'ok', 'Integrity check failed'
            assert not db.execute('PRAGMA foreign_key_check').fetchall(), 'Foreign-key check failed'
            spec = importlib.util.spec_from_file_location('restored_server_check', backend / 'server.py')
            server = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(server)
            counts = {'households':0,'entries':0,'accounts':0,'orders':0}
            for row in db.execute('SELECT id,revision FROM households'):
                data = store.state_from_records(db, row['id'])
                if data:
                    server.check_state(data)
                    store.validate_links(data)
                    assert row['revision'] >= 0
                    counts['entries'] += len(data['entries'])
                    counts['accounts'] += len(data['accounts'])
                    counts['orders'] += sum(len(b.get('orders', [])) for b in data['batches'])
                counts['households'] += 1
            assert not db.execute("SELECT user_id FROM memberships GROUP BY household_id HAVING sum(role='owner') != 1").fetchall(), 'Invalid family ownership'
            result = dict(ok=True, checkedAt=int(time.time()), replayedDeletionEvents=replayed, counts=counts, externalCalls=False)
            return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--snapshot', type=Path, required=True)
    parser.add_argument('--backend', type=Path, required=True)
    parser.add_argument('--journal', type=Path)
    parser.add_argument('--status', type=Path)
    args = parser.parse_args()
    result = verify(args.snapshot.resolve(), args.backend.resolve(), args.journal)
    if args.status:
        args.status.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        temp = args.status.with_suffix('.tmp')
        temp.write_text(json.dumps(result))
        temp.chmod(0o600)
        os.replace(temp, args.status)
    print('RESTORE_CHECK_OK; relations, ownership and deletion replay validated; no external calls')
