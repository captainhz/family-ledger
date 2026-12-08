"""Run manually in the server terminal. Secret entry is hidden, never an argument."""
import getpass
import os
import sys
from pathlib import Path
import re
import subprocess
import tempfile
import json
import urllib.request


def require_terminal():
    if not sys.stdin.isatty():
        raise SystemExit('Use an interactive server terminal for hidden entry')
    tty = os.open('/dev/tty', os.O_RDWR | os.O_NOCTTY)
    os.close(tty)


def main():
    if os.geteuid() != 0:
        raise SystemExit('Run as root in the server terminal')
    require_terminal()
    target = Path('/etc/family-ledger.env')
    if not target.is_file() or target.is_symlink():
        raise SystemExit('Expected existing private environment file')
    print('WeChat AppID: wxc03b03548b45ad81')
    print('Paste AppSecret at the hidden prompt. It will not appear on screen or in shell history.')
    secret = getpass.getpass('AppSecret (hidden): ')
    again = getpass.getpass('Confirm AppSecret (hidden): ')
    if secret != again:
        raise SystemExit('Entries differ; configuration unchanged')
    if not re.fullmatch(r'[A-Za-z0-9]{32}', secret):
        raise SystemExit('Expected a 32-character WeChat AppSecret; configuration unchanged')
    original = target.read_bytes()
    lines = [line for line in original.decode().splitlines() if not re.match(r'^\s*LEDGER_WECHAT_(APPID|APPSECRET)=', line)]
    content = '\n'.join(lines) + '\nLEDGER_WECHAT_APPID=wxc03b03548b45ad81\nLEDGER_WECHAT_APPSECRET=' + secret + '\n'
    def replace(data):
        descriptor, name = tempfile.mkstemp(prefix='.ledger-wechat-', dir=str(target.parent))
        try:
            os.fchmod(descriptor, 0o600)
            with os.fdopen(descriptor, 'wb') as output:
                output.write(data); output.flush(); os.fsync(output.fileno())
            os.replace(name, target)
        finally:
            if os.path.exists(name): os.unlink(name)
    replace(content.encode())
    secret = again = content = None
    try:
        subprocess.run(['systemctl', 'restart', 'family-ledger'], check=True)
        import time
        for _ in range(15):
            try:
                with urllib.request.urlopen('http://127.0.0.1:8080/api/wechat/status', timeout=2) as response:
                    if json.load(response).get('enabled') is True:
                        break
            except (OSError, ValueError): pass
            time.sleep(1)
        else: raise RuntimeError('WeChat endpoint not enabled')
    except Exception:
        replace(original)
        subprocess.run(['systemctl', 'restart', 'family-ledger'], check=True)
        raise SystemExit('Activation failed; restored original environment. No secret displayed.') from None
    print('WECHAT_CONFIGURED; permission 0600; service restarted. Verify with a real phone login.')


if __name__ == '__main__':
    main()
