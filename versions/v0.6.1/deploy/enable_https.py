"""Load an already-issued IP certificate and enable encrypted access."""
from pathlib import Path
import subprocess

cert = Path('/var/lib/ledger-acme/certificates/111.231.67.87.crt')
key = cert.with_suffix('.key')
if not cert.exists() or not key.exists():
    raise SystemExit('Certificate missing; request the trusted certificate first.')
Path('/etc/nginx/conf.d/family-ledger-https.conf').write_text('''server {
    listen 443 ssl;
    server_name 111.231.67.87;
    ssl_certificate /var/lib/ledger-acme/certificates/111.231.67.87.crt;
    ssl_certificate_key /var/lib/ledger-acme/certificates/111.231.67.87.key;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_session_cache shared:LEDGER:10m;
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
''')
Path('/etc/nginx/conf.d/family-ledger-http.conf').write_text('''server {
    listen 80;
    server_name 111.231.67.87;
    location ^~ /.well-known/acme-challenge/ { root /var/www/ledger-acme; }
    location / { return 301 https://111.231.67.87$request_uri; }
}
''')
Path('/etc/systemd/system/family-ledger-cert.service').write_text('''[Unit]
Description=Renew Family Ledger IP certificate
After=network-online.target
[Service]
Type=oneshot
ExecStart=/bin/sh /usr/local/bin/ledger-acme.sh --cron --home /var/lib/ledger-acme --server letsencrypt
ExecStartPost=/usr/sbin/nginx -t
ExecStartPost=/usr/bin/systemctl reload nginx
UMask=0077
''')
Path('/etc/systemd/system/family-ledger-cert.timer').write_text('''[Unit]
Description=Check short-lived IP certificate twice daily
[Timer]
OnCalendar=*-*-* 00,12:25:00
RandomizedDelaySec=900
Persistent=true
[Install]
WantedBy=timers.target
''')
subprocess.run(['nginx','-t'],check=True)
subprocess.run(['systemctl','daemon-reload'],check=True)
subprocess.run(['systemctl','reload','nginx'],check=True)
subprocess.run(['systemctl','enable','--now','family-ledger-cert.timer'],check=True)
print('HTTPS_READY https://111.231.67.87/mobile.html')
