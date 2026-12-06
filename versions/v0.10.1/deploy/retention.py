"""Retain three releases and three database snapshots; leave live data untouched."""
import argparse
import json
from pathlib import Path
import re
import shutil
import sqlite3

VERSION = re.compile(r'v(\d+)\.(\d+)\.(\d+)$')
BACKUP = re.compile(r'(?:before-v\d+\.\d+\.\d+-|ledger-)\d{8}-\d{6}\.sqlite3$')

def plan(root=Path('/opt/family-ledger'), uploads=Path('/root'), backups=Path('/var/backups/family-ledger')):
    current = (root / 'current').resolve(strict=True)
    releases = root / 'releases'
    if current.parent != releases.resolve() or not VERSION.fullmatch(current.name):
        raise RuntimeError('Current release is outside the expected release folder')
    versions = sorted((p for p in releases.iterdir() if p.is_dir() and not p.is_symlink() and VERSION.fullmatch(p.name)), key=lambda p: tuple(map(int, VERSION.fullmatch(p.name).groups())), reverse=True)
    keep = {current.name}
    for path in versions:
        if len(keep) < 3:
            keep.add(path.name)
    delete = [p for p in versions if p.name not in keep]
    retained_uploads = []
    for path in uploads.iterdir():
        match = re.fullmatch(r'family-ledger-(v\d+\.\d+\.\d+)(?:-final)?(?:\.tar\.gz)?', path.name)
        if match and not path.is_symlink():
            if match.group(1) not in keep:
                delete.append(path)
            else:
                retained_uploads.append(str(path))
    snapshots = sorted((p for p in backups.iterdir() if p.is_file() and not p.is_symlink() and BACKUP.fullmatch(p.name)), key=lambda p: (p.stat().st_mtime_ns, p.name), reverse=True)
    for snapshot in snapshots[:3]:
        connection = sqlite3.connect(snapshot.as_uri() + '?mode=ro', uri=True)
        try:
            if connection.execute('PRAGMA quick_check').fetchone()[0] != 'ok':
                raise RuntimeError('Retained snapshot integrity check failed: ' + snapshot.name)
        finally:
            connection.close()
    delete.extend(snapshots[3:])
    def size(path):
        return sum(p.stat().st_size for p in path.rglob('*') if p.is_file() and not p.is_symlink()) if path.is_dir() else path.stat().st_size
    return {'current': str(current), 'keep_versions': sorted(keep), 'keep_uploads': retained_uploads, 'keep_backups': [str(p) for p in snapshots[:3]], 'delete': [str(p) for p in delete], 'delete_count': len(delete), 'bytes_to_free': sum(size(p) for p in delete)}

def apply(result, root=Path('/opt/family-ledger')):
    if str((root / 'current').resolve(strict=True)) != result['current']:
        raise RuntimeError('Current version changed; run retention again')
    for name in result['delete']:
        path = Path(name)
        if path.is_symlink() or path == Path(result['current']):
            raise RuntimeError('Refusing unsafe retention path')
        if path.is_dir():
            shutil.rmtree(path)
        else:
            path.unlink()

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    result = plan()
    print(json.dumps(result, ensure_ascii=False, indent=2))
    if args.apply:
        apply(result)
        audit = Path('/opt/family-ledger/retention-last.json')
        audit.write_text(json.dumps(result, ensure_ascii=False, indent=2))
        audit.chmod(0o600)
        print('RETENTION COMPLETE; kept three versions and three database snapshots')
