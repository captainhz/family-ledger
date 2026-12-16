"""Enable current-domain renewal with the already-installed official ACME client.

Preserve the current Tencent certificate until issuance and validation succeed.
No credentials, certificate content or ACME responses are printed.
"""
from datetime import datetime
from pathlib import Path
import os
import re
import ssl
import subprocess
import time

DOMAIN='mini-program.hzmsph.com'
CLIENT=Path('/usr/local/bin/ledger-acme.sh')
HOME=Path('/var/lib/ledger-acme')
HTTP=Path('/etc/nginx/conf.d/family-ledger-domain-http.conf')
HTTPS=Path('/etc/nginx/conf.d/z-family-ledger-domain-https.conf')

def configure():
    if not CLIENT.is_file() or not HOME.is_dir():
        raise RuntimeError('Existing ACME client/account missing')
    old_http,old_https=HTTP.read_bytes(),HTTPS.read_bytes()
    if DOMAIN not in old_https.decode():
        raise RuntimeError('Current domain configuration mismatch')
    backup=Path('/root')/('family-ledger-renewal-'+datetime.now().strftime('%Y%m%d-%H%M%S'))
    backup.mkdir(mode=0o700)
    for name,content in [('http.conf',old_http),('https.conf',old_https)]:
        file=backup/name;file.write_bytes(content);file.chmod(0o600)
    HTTP.write_text('server {\n listen 80;\n server_name '+DOMAIN+';\n location ^~ /.well-known/acme-challenge/ { root /var/www/ledger-acme; }\n location / { return 301 https://'+DOMAIN+'$request_uri; }\n}\n')
    log=backup/'acme.log'
    try:
        subprocess.run(['nginx','-t'],check=True,capture_output=True)
        subprocess.run(['systemctl','reload','nginx'],check=True)
        tls=Path('/etc/family-ledger/tls')/(DOMAIN+'-auto')
        tls.mkdir(mode=0o700,exist_ok=True);tls.chmod(0o700)
        base=['/bin/sh',str(CLIENT),'--home',str(HOME),'--server','letsencrypt']
        fd=os.open(log,os.O_WRONLY|os.O_CREAT|os.O_APPEND,0o600)
        with os.fdopen(fd,'w') as output:
            issued=subprocess.run(base+['--issue','-d',DOMAIN,'--webroot','/var/www/ledger-acme','--keylength','2048'],stdout=output,stderr=output)
            # acme.sh exit 2 means a valid certificate exists and renewal is not due.
            if issued.returncode not in (0,2):
                raise RuntimeError('Domain issuance failed; current certificate retained; inspect private log')
            subprocess.run(base+['--install-cert','-d',DOMAIN,'--key-file',str(tls/'private.key'),'--fullchain-file',str(tls/'fullchain.crt'),'--reloadcmd','/usr/sbin/nginx -t && /usr/bin/systemctl reload nginx'],stdout=output,stderr=output,check=True)
        certificate,key=tls/'fullchain.crt',tls/'private.key'
        certificate.chmod(0o600);key.chmod(0o600)
        decoded=ssl._ssl._test_decode_cert(str(certificate))
        if ('DNS',DOMAIN) not in decoded.get('subjectAltName',()) or ssl.cert_time_to_seconds(decoded['notAfter'])-time.time()<30*86400:
            raise RuntimeError('Issued domain certificate validation failed')
        public=subprocess.check_output(['openssl','x509','-in',str(certificate),'-pubkey','-noout'])
        private=subprocess.check_output(['openssl','pkey','-in',str(key),'-pubout'],stderr=subprocess.PIPE)
        if public!=private:raise RuntimeError('Certificate key mismatch')
        config=old_https.decode()
        for directive,file in [('ssl_certificate',certificate),('ssl_certificate_key',key)]:
            config,count=re.subn(r'(?m)^(\s*'+directive+r'\s+)[^;]+;',lambda m:m[1]+str(file)+';',config)
            if count!=1:raise RuntimeError('Unexpected TLS configuration')
        HTTPS.write_text(config)
        subprocess.run(['nginx','-t'],check=True,capture_output=True)
        subprocess.run(['systemctl','reload','nginx'],check=True)
        subprocess.run(['systemctl','enable','--now','family-ledger-cert.timer'],check=True,capture_output=True)
        print('DOMAIN_AUTO_RENEWAL_READY; certificate validated; existing twice-daily timer covers current domain')
        print('CERTIFICATE_EXPIRES '+decoded['notAfter'])
    except Exception:
        HTTP.write_bytes(old_http);HTTPS.write_bytes(old_https)
        failed=HOME/DOMAIN
        if failed.is_dir() and not (failed/(DOMAIN+'.cer')).exists():
            failed.rename(backup/'failed-domain-request')
        subprocess.run(['nginx','-t'],check=True,capture_output=True)
        subprocess.run(['systemctl','reload','nginx'],check=True)
        raise

if __name__=='__main__':configure()
