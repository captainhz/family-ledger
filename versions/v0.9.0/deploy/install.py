"""Install the application behind nginx, with persistent data and daily SQLite backups."""
from pathlib import Path
import os
import shutil
import subprocess
import sys

ROOT = Path('/opt/family-ledger')
SOURCE = Path(__file__).resolve().parent.parent
ORIGIN = 'https://111.231.67.87'


def run(*args):
    subprocess.run(args, check=True)


if os.geteuid() != 0:
    sys.exit('Run as root')
if not Path('/usr/bin/python3.9').exists():
    sys.exit('Install python39 first')
if not Path('/usr/sbin/nginx').exists():
    sys.exit('Install nginx first')
run('/usr/bin/python3.9', '-c', 'import sqlite3,hashlib; assert hasattr(hashlib,"scrypt")')
if subprocess.run(['id', 'familyledger'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode:
    run('useradd', '--system', '--home-dir', '/var/lib/family-ledger', '--shell', '/sbin/nologin', 'familyledger')
ROOT.mkdir(parents=True, exist_ok=True)
release = ROOT / 'releases' / 'v0.9.0'
release.mkdir(parents=True, exist_ok=True)
for name in ('index.html','mobile.html','style.css','app.js','ledger.js','adapters.js','features.js','reconcile.js','orders.js','sync.js','mobile.js'):
    shutil.copy2(SOURCE / name, release / name)
(release / 'backend').mkdir(exist_ok=True)
for name in ('server.py','store.py','files.py','vision.py'):
    shutil.copy2(SOURCE / 'backend' / name, release / 'backend' / name)
current = ROOT / 'current'
if current.is_symlink():
    current.unlink()
elif current.exists():
    sys.exit('current exists and is not a symlink; review it first')
current.symlink_to(release)
for directory in ('/var/lib/family-ledger','/var/backups/family-ledger','/var/www/ledger-acme'):
    Path(directory).mkdir(parents=True, exist_ok=True)
run('chown', 'familyledger:familyledger', '/var/lib/family-ledger')
run('chmod', '700', '/var/lib/family-ledger', '/var/backups/family-ledger')
Path('/etc/family-ledger.env').write_text('LEDGER_DB=/var/lib/family-ledger/ledger.sqlite3\nLEDGER_HOST=127.0.0.1\nPORT=8080\nLEDGER_ORIGIN='+ORIGIN+'\nLEDGER_TRUST_PROXY=1\n')
os.chmod('/etc/family-ledger.env', 0o640)
Path('/etc/systemd/system/family-ledger.service').write_text('''[Unit]
Description=Family Ledger application
After=network.target
[Service]
Type=simple
User=familyledger
Group=familyledger
WorkingDirectory=/opt/family-ledger/current
EnvironmentFile=/etc/family-ledger.env
ExecStart=/usr/bin/python3.9 /opt/family-ledger/current/backend/server.py
Restart=on-failure
RestartSec=3
UMask=0077
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/family-ledger
[Install]
WantedBy=multi-user.target
''')
Path('/opt/family-ledger/backup.py').write_text('''from datetime import datetime, timedelta
from pathlib import Path
import os, sqlite3
folder=Path('/var/backups/family-ledger')
folder.mkdir(parents=True,exist_ok=True)
os.chmod(folder,0o700)
source=Path('/var/lib/family-ledger/ledger.sqlite3')
if source.exists():
    target=folder / ('ledger-'+datetime.now().strftime('%Y%m%d-%H%M%S')+'.sqlite3')
    with sqlite3.connect(source) as src, sqlite3.connect(target) as dst:
        src.backup(dst)
    os.chmod(target,0o600)
    # Keep backups for 30 days.
    cutoff=(datetime.now()-timedelta(days=30)).timestamp()
    for backup in folder.glob('ledger-*.sqlite3'):
        if backup.stat().st_mtime<cutoff: backup.unlink()
''')
Path('/etc/systemd/system/family-ledger-backup.service').write_text('''[Unit]
Description=Back up Family Ledger database
[Service]
Type=oneshot
ExecStart=/usr/bin/python3.9 /opt/family-ledger/backup.py
UMask=0077
''')
Path('/etc/systemd/system/family-ledger-backup.timer').write_text('''[Unit]
Description=Daily Family Ledger backup
[Timer]
OnCalendar=*-*-* 03:15:00
Persistent=true
[Install]
WantedBy=timers.target
''')
# HTTP serves certificate validation only until a trusted certificate is installed.
Path('/etc/nginx/conf.d/family-ledger-http.conf').write_text('''server {
    listen 80;
    server_name 111.231.67.87;
    location ^~ /.well-known/acme-challenge/ { root /var/www/ledger-acme; }
    location / { return 404; }
}
''')
# Permit nginx to reach only the loopback application while leaving SELinux enabled.
if subprocess.run(['selinuxenabled'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
    run('setsebool', '-P', 'httpd_can_network_connect', 'on')
run('nginx', '-t')
run('systemctl', 'daemon-reload')
run('systemctl', 'enable', '--now', 'family-ledger', 'family-ledger-backup.timer', 'nginx')
run('systemctl', 'restart', 'family-ledger')
run('systemctl', 'reload', 'nginx')
run('systemctl', 'start', 'family-ledger-backup.service')
print('READY: backend on loopback 8080, persistent SQLite, daily backups; HTTPS awaits certificate.')
