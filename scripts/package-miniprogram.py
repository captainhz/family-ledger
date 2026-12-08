"""Package native sources only; never include private configs or runtime data."""
import hashlib
import json
import re
from pathlib import Path
import zipfile

root = Path(__file__).resolve().parent.parent
source = root / 'miniprogram'
match = re.search(r"version:\s*'([0-9]+\.[0-9]+\.[0-9]+)'", (source / 'config.js').read_text())
if not match:
    raise ValueError('Missing mini program version')
version = match.group(1)
target = root / 'dist' / ('family-ledger-miniprogram-v' + version + '.zip')
target.parent.mkdir(exist_ok=True)
allowed_top = {'app.js', 'app.json', 'app.wxss', 'config.js', 'project.config.json', 'sitemap.json', 'README.md'}
allowed_dirs = {'pages', 'utils', 'components', 'assets'}
files = []
for path in sorted(source.rglob('*')):
    if not path.is_file():
        continue
    relative = path.relative_to(source)
    if len(relative.parts) == 1 and relative.name not in allowed_top:
        continue
    if len(relative.parts) > 1 and relative.parts[0] not in allowed_dirs:
        continue
    if path.suffix not in {'.js', '.json', '.wxml', '.wxss', '.png', '.md'}:
        continue
    if 'private' in relative.name or relative.name.startswith('.'):
        continue
    files.append(path)
with zipfile.ZipFile(target, 'w', compression=zipfile.ZIP_DEFLATED) as archive:
    for path in files:
        archive.write(path, 'family-ledger-miniprogram/' + path.relative_to(source).as_posix())
with zipfile.ZipFile(target) as archive:
    assert len(archive.namelist()) == len(files)
    assert archive.testzip() is None
    app = json.loads(archive.read('family-ledger-miniprogram/app.json'))
    for page in app['pages']:
        for extension in ('js', 'json', 'wxml', 'wxss'):
            assert 'family-ledger-miniprogram/' + page + '.' + extension in archive.namelist()
print(target)
print(str(len(files)) + ' files, ' + str(target.stat().st_size) + ' bytes')
print('SHA256 ' + hashlib.sha256(target.read_bytes()).hexdigest())
