"""Verify newest snapshot; no production DB writes, providers or listener."""
from pathlib import Path
import subprocess
files=list(Path('/var/backups/family-ledger').glob('*.sqlite3'))
if not files:raise RuntimeError('No backup snapshot')
latest=max(files,key=lambda p:p.stat().st_mtime_ns)
subprocess.run(['/usr/bin/python3.9','/opt/family-ledger/restore_check.py','--snapshot',str(latest),'--backend','/opt/family-ledger/current/backend','--journal','/var/lib/family-ledger/deletions.jsonl','--status','/var/lib/family-ledger/restore-status.json'],check=True)
