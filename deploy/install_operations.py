"""Install bounded monitoring and isolated weekly restore verification."""
from pathlib import Path
import re
import shutil
import subprocess

root=Path('/opt/family-ledger')
source=Path(__file__).resolve().parent
for name in ('monitor.py','restore_check.py','verify_latest_backup.py'):
    shutil.copy2(source/name,root/name);(root/name).chmod(0o700)
config=Path('/etc/nginx/conf.d/z-family-ledger-domain-https.conf').read_text()
certificate=re.search(r'(?m)^\s*ssl_certificate\s+([^;]+);',config).group(1)
if not re.fullmatch(r'/[A-Za-z0-9/_.-]+',certificate):raise RuntimeError('Unexpected certificate path')
units=Path('/etc/systemd/system')
for name,command,calendar in [
    ('monitor','/usr/bin/python3.9 /opt/family-ledger/monitor.py --certificate '+certificate,'hourly'),
    ('restore-check','/usr/bin/python3.9 /opt/family-ledger/verify_latest_backup.py','Sun *-*-* 04:15:00')]:
    prefix='family-ledger-'+name
    (units/(prefix+'.service')).write_text('[Unit]\nDescription=Family ledger '+name+'\nAfter=family-ledger.service\n[Service]\nType=oneshot\nUMask=0077\nExecStart='+command+'\nPrivateTmp=true\nNoNewPrivileges=true\nProtectSystem=strict\nReadWritePaths=/var/lib/family-ledger\n')
    (units/(prefix+'.timer')).write_text('[Unit]\nDescription=Family ledger '+name+' schedule\n[Timer]\nOnCalendar='+calendar+'\nPersistent=true\nRandomizedDelaySec=120\n[Install]\nWantedBy=timers.target\n')
subprocess.run(['systemctl','daemon-reload'],check=True)
subprocess.run(['systemctl','enable','--now','family-ledger-monitor.timer','family-ledger-restore-check.timer'],check=True)
subprocess.run(['systemctl','start','family-ledger-restore-check.service'],check=True)
subprocess.run(['systemctl','start','family-ledger-monitor.service'],check=True)
print('OPERATIONS_READY; hourly checks and weekly isolated restore enabled')
