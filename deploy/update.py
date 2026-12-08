"""Update code only; keep database, accounts, model configuration and certificates."""
from datetime import datetime
import json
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
release = root / 'releases' / 'v0.12.1'
if release.exists():
    raise SystemExit('Version already exists; review before replacing a release.')
database = Path('/var/lib/family-ledger/ledger.sqlite3')
backup = Path('/var/backups/family-ledger') / ('before-v0.12.1-' + datetime.now().strftime('%Y%m%d-%H%M%S') + '.sqlite3')
with sqlite3.connect(database) as src, sqlite3.connect(backup) as dst:
    src.backup(dst)
os.chmod(backup, 0o600)
release.mkdir(parents=True)
release.chmod(0o755)
for name in ('index.html','mobile.html','style.css','app.js','ledger.js','adapters.js','features.js','reconcile.js','orders.js','annual.js','sync.js','mobile.js','phone-ui.js'):
    shutil.copy2(source / name, release / name)
(release / 'backend').mkdir()
for name in ('server.py','store.py','files.py','vision.py','wechat_auth.py'):
    shutil.copy2(source / 'backend' / name, release / 'backend' / name)
for path in release.rglob('*'):
    path.chmod(0o755 if path.is_dir() else 0o644)
next_link = root / 'current-next'
if next_link.is_symlink():
    next_link.unlink()
next_link.symlink_to(release)
os.replace(next_link, current)
try:
    subprocess.run(['systemctl', 'restart', 'family-ledger'], check=True)
    for i in range(15):
        try:
            with urllib.request.urlopen('http://127.0.0.1:8080/api/health', timeout=2) as response:
                data = json.load(response)
                if data.get('version') == '0.12.1':
                    break
        except OSError:
            pass
        time.sleep(1)
    else:
        raise RuntimeError('New version did not become healthy')
except Exception:
    next_link.symlink_to(previous)
    os.replace(next_link, current)
    subprocess.run(['systemctl', 'restart', 'family-ledger'], check=True)
    raise
print('DEPLOYED v0.12.1; previous=' + str(previous) + '; backup=' + str(backup))

# Run only after the new service has passed health checks.
for name in ('backup.py', 'retention.py'):
    shutil.copy2(source / 'deploy' / name, root / name)
    (root / name).chmod(0o700)
subprocess.run(['python3.9', str(root / 'retention.py'), '--apply'], check=True)
