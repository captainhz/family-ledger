"""Local health/expiry/capacity checks. No ledger data or credentials in status."""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import shutil
import ssl
import subprocess
import time
import urllib.request


def inspect(root=Path('/var/lib/family-ledger'), backups=Path('/var/backups/family-ledger'), certificate=None):
    issues = []
    now = time.time()
    expiry_days = None
    if certificate and certificate.is_file():
        try:
            decoded = ssl._ssl._test_decode_cert(str(certificate))
            expiry_days = int((ssl.cert_time_to_seconds(decoded['notAfter'])-now)//86400)
            if expiry_days <= 30:
                issues.append('网站证书将在30天内到期，请检查续签任务')
        except Exception:
            issues.append('证书状态无法读取')
    else:
        issues.append('尚未配置当前域名证书检测路径')
    try:
        with urllib.request.urlopen('http://127.0.0.1:8080/api/health', timeout=5) as response:
            health = json.load(response)
            if not health.get('ok'):
                issues.append('账本服务健康检查异常')
    except Exception:
        issues.append('账本服务无法连接')
    disk = shutil.disk_usage(root)
    if disk.free < 512*1024*1024 or disk.free/disk.total < .1:
        issues.append('服务器磁盘可用空间不足')
    files = list(backups.glob('*.sqlite3'))
    age = (now-max(p.stat().st_mtime for p in files))/3600 if files else None
    if age is None or age > 30:
        issues.append('数据库备份超过30小时未更新')
    for directory in (root, backups):
        if directory.stat().st_mode & 0o077:
            issues.append('数据或备份目录权限需要收紧')
    if any(p.stat().st_mode & 0o077 for p in files):
        issues.append('备份文件权限需要收紧')
    if any(p.stat().st_mode & 0o077 for p in root.glob('ledger.sqlite3*')):
        issues.append('数据库文件权限需要收紧')
    recent_errors=0
    for file in (root/'logs').glob('service.jsonl*'):
        for line in file.read_text().splitlines():
            try:
                event=json.loads(line)
                if event.get('status',0)>=500 and now-datetime.fromisoformat(event['time']).timestamp()<900:
                    recent_errors+=1
            except (ValueError,KeyError,TypeError):
                continue
    if recent_errors:
        issues.append('近15分钟出现服务错误，请检查脱敏运行日志')
    restored = root / 'restore-status.json'
    if not restored.is_file():
        issues.append('尚无成功的备份恢复验证记录')
    else:
        try:
            status = json.loads(restored.read_text())
            if not status.get('ok') or now-status['checkedAt'] > 8*86400:
                issues.append('备份恢复验证记录已过期')
        except Exception:
            issues.append('备份恢复验证状态异常')
    return dict(state='warning' if issues else '正常', checkedAt=datetime.now(timezone.utc).isoformat(), certificateDays=expiry_days, backupAgeHours=None if age is None else round(age,1), freeMB=disk.free//(1024*1024), issues=list(dict.fromkeys(issues)))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--certificate', type=Path)
    args = parser.parse_args()
    root = Path('/var/lib/family-ledger')
    result = inspect(root, certificate=args.certificate)
    target = root / 'ops-status.json'
    temp = root / 'ops-status.tmp'
    temp.write_text(json.dumps(result, ensure_ascii=False))
    temp.chmod(0o600)
    os.replace(temp, target)
    # Service can read the owner-only status, which contains no secrets.
    import pwd
    owner = pwd.getpwnam('familyledger')
    os.chown(target, owner.pw_uid, owner.pw_gid)
    print('LEDGER_MONITOR '+result['state']+'; issues='+str(len(result['issues'])), flush=True)
    if result['issues']:
        raise SystemExit(1)
