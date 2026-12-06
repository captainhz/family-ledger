"""Daily SQLite snapshot; retain the three latest daily or pre-release snapshots."""
from datetime import datetime
from pathlib import Path
import os
import re
import sqlite3

folder = Path('/var/backups/family-ledger')
folder.mkdir(parents=True, exist_ok=True)
folder.chmod(0o700)
source = Path('/var/lib/family-ledger/ledger.sqlite3')
if source.exists():
    target = folder / ('ledger-' + datetime.now().strftime('%Y%m%d-%H%M%S') + '.sqlite3')
    with sqlite3.connect(source) as src, sqlite3.connect(target) as dst:
        src.backup(dst)
    target.chmod(0o600)
    with sqlite3.connect(target) as db:
        if db.execute('PRAGMA quick_check').fetchone()[0] != 'ok':
            raise RuntimeError('New backup integrity check failed; no snapshots removed')
    pattern = re.compile(r'(?:before-v\d+\.\d+\.\d+-|ledger-)\d{8}-\d{6}\.sqlite3$')
    snapshots = sorted((p for p in folder.iterdir() if p.is_file() and not p.is_symlink() and pattern.fullmatch(p.name)), key=lambda p: (p.stat().st_mtime_ns, p.name), reverse=True)
    for snapshot in snapshots[3:]:
        snapshot.unlink()
