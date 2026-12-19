"""Update code only; keep database, accounts, model configuration and certificates."""
from datetime import datetime
import json
import hashlib
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import time
import urllib.request

source = Path(__file__).resolve().parent.parent
root = Path('/opt/family-ledger')
current = root / 'current'
previous = current.resolve(strict=True)
release = root / 'releases' / 'v0.14.0'
if release.exists():
    raise SystemExit('Version already exists; review before replacing a release.')
database = Path('/var/lib/family-ledger/ledger.sqlite3')
backup = Path('/var/backups/family-ledger') / ('before-v0.14.0-' + datetime.now().strftime('%Y%m%d-%H%M%S') + '.sqlite3')
# The snapshot is taken after stopping writes, immediately before migrations.
release.mkdir(parents=True)
release.chmod(0o755)
for name in ('index.html','mobile.html','style.css','app.js','ledger.js','adapters.js','features.js','reconcile.js','orders.js','annual.js','sync.js','mobile.js','phone-ui.js','privacy.html'):
    shutil.copy2(source / name, release / name)
(release / 'backend').mkdir()
for name in ('server.py','store.py','files.py','vision.py','wechat_auth.py','accounts.py','transport.py'):
    shutil.copy2(source / 'backend' / name, release / 'backend' / name)
for path in release.rglob('*'):
    path.chmod(0o755 if path.is_dir() else 0o644)
# Stop writes before the recovery snapshot. Rollback restores code AND database.
subprocess.run(['systemctl', 'stop', 'family-ledger'], check=True)
backup_valid = False
def business_fingerprint(db):
    tables=('users','households','memberships','vision_config','ledger_records','source_records','review_tasks','account_postings')
    return {table:hashlib.sha256(json.dumps(sorted(db.execute('SELECT * FROM '+table).fetchall()),ensure_ascii=False).encode()).hexdigest() for table in tables}
try:
    with sqlite3.connect(database) as src, sqlite3.connect(backup) as dst:
        src.backup(dst)
        before=business_fingerprint(src)
        if dst.execute('PRAGMA quick_check').fetchone()[0] != 'ok':
            raise RuntimeError('Recovery snapshot validation failed')
    os.chmod(backup, 0o600)
    backup_valid = True
    next_link = root / 'current-next'
    if next_link.is_symlink():
        next_link.unlink()
    next_link.symlink_to(release)
    os.replace(next_link, current)
    subprocess.run(['systemctl', 'start', 'family-ledger'], check=True)
    for i in range(15):
        try:
            with urllib.request.urlopen('http://127.0.0.1:8080/api/health', timeout=2) as response:
                data = json.load(response)
                if data.get('version') == '0.14.0':
                    break
        except OSError:
            pass
        time.sleep(1)
    else:
        raise RuntimeError('New version did not become healthy')
    with sqlite3.connect(database) as db:
        if business_fingerprint(db)!=before:
            raise RuntimeError('Unexpected ledger/account/configuration mutation during deployment')
except Exception:
    subprocess.run(['systemctl', 'stop', 'family-ledger'], check=True)
    next_link = root / 'current-next'
    if next_link.is_symlink():
        next_link.unlink()
    next_link.symlink_to(previous)
    os.replace(next_link, current)
    if backup_valid:
        with sqlite3.connect(backup) as src, sqlite3.connect(database) as dst:
            src.backup(dst)
            if dst.execute('PRAGMA quick_check').fetchone()[0] != 'ok':
                raise RuntimeError('Rollback database integrity failed')
    subprocess.run(['systemctl', 'start', 'family-ledger'], check=True)
    raise
print('DEPLOYED v0.14.0; recovery snapshot validated; code and database rollback supported')

# Existing retention policy runs only after verified health.
for name in ('backup.py', 'retention.py'):
    shutil.copy2(source / 'deploy' / name, root / name)
    (root / name).chmod(0o700)
subprocess.run(['python3.9', str(root / 'retention.py'), '--apply'], check=True)
