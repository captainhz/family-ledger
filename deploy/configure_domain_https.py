"""Install a Tencent Nginx certificate bundle without exposing keys or changing ledger data.

Run on the existing server as root with a local, privately uploaded certificate zip.
With --make-canonical, the old IP URL redirects to the new domain. Existing ACME
validation paths and IP certificate renewal remain in place. No CA API keys needed.
"""
import argparse
from datetime import datetime
import hashlib
from pathlib import Path
import re
import ssl
import subprocess
import time
import urllib.request
import zipfile


def domain_config(domain, certificate, key):
    return '''server {
    listen 443 ssl;
    server_name %s;
    ssl_certificate %s;
    ssl_certificate_key %s;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_session_cache shared:LEDGER_DOMAIN:10m;
    server_tokens off;
    client_max_body_size 12m;
    client_body_timeout 20s;
    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-Proto https;
        proxy_connect_timeout 5s;
        proxy_read_timeout 90s;
    }
}
''' % (domain, certificate, key)


def install(package, domain, expected_digest, canonical=False):
    if not re.fullmatch(r'(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}', domain):
        raise ValueError('Invalid domain')
    if hashlib.sha256(package.read_bytes()).hexdigest() != expected_digest:
        raise ValueError('Certificate package checksum mismatch')
    required = {
        'domain_https': Path('/etc/nginx/conf.d/z-family-ledger-domain-https.conf'),
        'ip_https': Path('/etc/nginx/conf.d/family-ledger-https.conf'),
        'ip_http': Path('/etc/nginx/conf.d/family-ledger-http.conf'),
        'env': Path('/etc/family-ledger.env'),
    }
    original = {name: path.read_bytes() for name, path in required.items()}
    origin = 'https://' + domain
    env = original['env'].decode()
    if len(re.findall(r'^LEDGER_ORIGIN=.*$', env, flags=re.M)) != 1:
        raise ValueError('Unexpected application origin configuration')
    env = re.sub(r'^LEDGER_ORIGIN=.*$', 'LEDGER_ORIGIN=' + origin, env, flags=re.M)
    ip_https = original['ip_https'].decode()
    ip_http = original['ip_http'].decode()
    # Preserve the existing IP TLS key and certificate, but redirect application paths.
    pattern = r'location / \{[^{}]*\}'
    if len(re.findall(pattern, ip_https)) != 1 or len(re.findall(pattern, ip_http)) != 1:
        raise ValueError('Unexpected IP Nginx configuration, manual review required')
    redirect = 'location / { return 301 ' + origin + '$request_uri; }'
    ip_https = re.sub(pattern, redirect, ip_https)
    ip_http = re.sub(pattern, redirect, ip_http)
    with zipfile.ZipFile(package) as archive:
        certs = [n for n in archive.namelist() if n.endswith('/' + domain + '_bundle.crt')]
        keys = [n for n in archive.namelist() if n.endswith('/' + domain + '.key')]
        if len(certs) != 1 or len(keys) != 1:
            raise ValueError('Expected one Nginx certificate bundle and one key')
        bundle, private = archive.read(certs[0]), archive.read(keys[0])
    stamp = datetime.now().strftime('%Y%m%d-%H%M%S')
    tls = Path('/etc/family-ledger/tls') / (domain + '-' + stamp)
    tls.mkdir(parents=True, mode=0o700)
    tls.chmod(0o700)
    certificate, key = tls / 'fullchain.crt', tls / 'private.key'
    certificate.write_bytes(bundle)
    key.write_bytes(private)
    certificate.chmod(0o600)
    key.chmod(0o600)
    decoded = ssl._ssl._test_decode_cert(str(certificate))
    if ('DNS', domain) not in decoded.get('subjectAltName', ()):
        raise ValueError('Certificate does not contain the exact requested domain')
    if ssl.cert_time_to_seconds(decoded['notAfter']) - time.time() < 86400:
        raise ValueError('Certificate expired or too close to expiration')
    cert_pub = subprocess.check_output(['openssl', 'x509', '-in', str(certificate), '-pubkey', '-noout'])
    key_pub = subprocess.check_output(['openssl', 'pkey', '-in', str(key), '-pubout'], stderr=subprocess.PIPE)
    if cert_pub != key_pub:
        raise ValueError('Certificate and private key do not match')
    backup = Path('/root/family-ledger-domain-config-' + stamp)
    backup.mkdir(mode=0o700)
    for name, path in required.items():
        destination = backup / (name + '.backup')
        destination.write_bytes(original[name])
        destination.chmod(0o600)
    replacements = {'domain_https': domain_config(domain, certificate, key).encode()}
    if canonical:
        replacements.update(ip_https=ip_https.encode(), ip_http=ip_http.encode(), env=env.encode())
    try:
        for name, content in replacements.items():
            required[name].write_bytes(content)
        required['env'].chmod(0o600)
        subprocess.run(['nginx', '-t'], check=True)
        if canonical:
            subprocess.run(['systemctl', 'restart', 'family-ledger'], check=True)
        for _ in range(15):
            try:
                with urllib.request.urlopen('http://127.0.0.1:8080/api/health', timeout=2) as response:
                    if response.status == 200:
                        break
            except OSError:
                pass
            time.sleep(1)
        else:
            raise RuntimeError('Application health check failed')
        subprocess.run(['systemctl', 'reload', 'nginx'], check=True)
    except Exception:
        for name, content in original.items():
            required[name].write_bytes(content)
        required['env'].chmod(0o600)
        subprocess.run(['nginx', '-t'], check=False)
        subprocess.run(['systemctl', 'restart', 'family-ledger'], check=False)
        subprocess.run(['systemctl', 'reload', 'nginx'], check=False)
        raise
    package.chmod(0o600)
    print('DOMAIN_CERTIFICATE_INSTALLED ' + origin + '; canonical=' + str(canonical) + '; rollback=' + str(backup))
    print('CERTIFICATE_EXPIRES ' + decoded['notAfter'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--package', type=Path, required=True)
    parser.add_argument('--domain', required=True)
    parser.add_argument('--sha256', required=True)
    parser.add_argument('--make-canonical', action='store_true', help='Only after independent public-domain access verification; changes login origin and redirects the old IP')
    args = parser.parse_args()
    install(args.package, args.domain, args.sha256, args.make_canonical)
