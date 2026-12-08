"""Deployment safety: default preserves the working IP; failed changes roll back."""
import contextlib
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile
import hashlib
import subprocess

spec = importlib.util.spec_from_file_location('domain_https', Path(__file__).resolve().parent.parent / 'deploy/configure_domain_https.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class DomainDeploymentTest(unittest.TestCase):
    def exercise(self, canonical=False, fail=False):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / 'root').mkdir()
            paths = {
                'domain': '/etc/nginx/conf.d/z-family-ledger-domain-https.conf',
                'https': '/etc/nginx/conf.d/family-ledger-https.conf',
                'http': '/etc/nginx/conf.d/family-ledger-http.conf',
                'env': '/etc/family-ledger.env',
            }
            original = {
                'domain': b'# former domain config\n',
                'https': b'server { listen 443 ssl; location / { proxy_pass http://127.0.0.1:8080; } }\n',
                'http': b'server { location ^~ /.well-known/acme-challenge/ { root /var/www/acme; } location / { return 301 https://192.0.2.1$request_uri; } }\n',
                'env': b'LEDGER_DB=/private/ledger.sqlite3\nLEDGER_ORIGIN=https://192.0.2.1\nOTHER=unchanged\n',
            }
            for name, path in paths.items():
                dest = root / path.lstrip('/')
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(original[name])
            package = root / 'certificate.zip'
            with zipfile.ZipFile(package, 'w') as archive:
                archive.writestr('example.com_nginx/example.com_bundle.crt', b'test-public-certificate')
                archive.writestr('example.com_nginx/example.com.key', b'test-only-key')
            digest = hashlib.sha256(package.read_bytes()).hexdigest()
            def mapped(value):
                value = str(value)
                return root / value.lstrip('/') if value.startswith(('/etc/', '/root/')) else Path(value)
            commands = []
            def run(args, **kwargs):
                commands.append(args)
                if fail and args == ['nginx', '-t'] and commands.count(args) == 1:
                    raise subprocess.CalledProcessError(1, args)
            class Response:
                status = 200
                def __enter__(self): return self
                def __exit__(self, *args): return False
            with contextlib.ExitStack() as stack:
                stack.enter_context(patch.object(module, 'Path', side_effect=mapped))
                stack.enter_context(patch.object(module.ssl._ssl, '_test_decode_cert', return_value={'subjectAltName': (('DNS', 'example.com'),), 'notAfter': 'Jan 01 00:00:00 2099 GMT'}))
                stack.enter_context(patch.object(module.subprocess, 'check_output', return_value=b'matching-public-key'))
                stack.enter_context(patch.object(module.subprocess, 'run', side_effect=run))
                stack.enter_context(patch.object(module.urllib.request, 'urlopen', return_value=Response()))
                if fail:
                    with self.assertRaises(subprocess.CalledProcessError):
                        module.install(package, 'example.com', digest, canonical)
                else:
                    module.install(package, 'example.com', digest, canonical)
            current = {name: (root / path.lstrip('/')).read_bytes() for name, path in paths.items()}
            if fail:
                self.assertEqual(current, original)
            elif not canonical:
                for name in ('https', 'http', 'env'):
                    self.assertEqual(current[name], original[name])
                self.assertNotIn(['systemctl', 'restart', 'family-ledger'], commands)
                self.assertIn(b'server_name example.com;', current['domain'])
            else:
                self.assertIn(b'LEDGER_ORIGIN=https://example.com', current['env'])
                self.assertIn(b'OTHER=unchanged', current['env'])
                self.assertIn(b'/.well-known/acme-challenge/', current['http'])
                self.assertIn(b'return 301 https://example.com$request_uri', current['https'])
            for key in root.rglob('private.key'):
                self.assertEqual(key.stat().st_mode & 0o777, 0o600)
                self.assertEqual(key.parent.stat().st_mode & 0o777, 0o700)

    def test_install_only_preserves_existing_access(self):
        self.exercise()

    def test_explicit_canonical_migration(self):
        self.exercise(canonical=True)

    def test_nginx_failure_restores_all_configuration(self):
        self.exercise(canonical=True, fail=True)

if __name__ == '__main__':
    unittest.main()
