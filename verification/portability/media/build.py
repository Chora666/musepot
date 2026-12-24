"""Build the separate media test kit, never a product release."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import zipfile

here = Path(__file__).resolve().parent
repo = here.parents[2]
out = Path(sys.argv[1]) if len(sys.argv) > 1 else repo.parent
index = json.loads(subprocess.check_output(['node', 'tools/space-source.mjs', 'manifest'], cwd=repo))
version = index['revision']
if version != '1.0.23':
    raise SystemExit('Revalidate this experiment before changing the version.')
prefix = f'MusePot-v{version}-Media-SDK-Probe'
kit = out / (prefix + '.zip')
prompt = out / (prefix + '-提示词.txt')
folder = 'verification/portability/media/'


def sha(data):
    return hashlib.sha256(data).hexdigest()


service, = (item for item in index['server'] if item['path'] == 'services.mjs')
name = 'prototype/install/services.mjs'
data = (repo / name).read_bytes()
if sha(data) != service['sha256'] or len(data) != service['bytes']:
    raise SystemExit('Inventory changed ' + name)
files = {name: data}
for name in ['probe.mjs', 'sdk-contract.ts', 'check.mjs', 'selftest.mjs']:
    files[folder + name] = (here / name).read_bytes()
for name in ['README.md', 'report-template.json']:
    files[name] = (here / name).read_bytes()
files['LICENSE'] = (repo / 'LICENSE').read_bytes()
host = {'prototype/install/services.mjs', folder + 'probe.mjs', folder + 'sdk-contract.ts'}
manifest = dict(kind='media-sdk-zero-generation', version=version, files=[
    dict(path=name, bytes=len(data), sha256=sha(data), host=name in host)
    for name, data in files.items()])
files['manifest.json'] = (json.dumps(manifest, indent=2) + '\n').encode()
out.mkdir(parents=True, exist_ok=True)
if prompt.exists() or kit.exists():
    raise SystemExit('Use a new output directory to preserve previous experiments.')
with zipfile.ZipFile(kit, 'x') as archive:
    for name, data in files.items():
        info = zipfile.ZipInfo(name)
        info.external_attr = 0o100644 << 16
        archive.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED)
digest = sha(kit.read_bytes())
prompt.write_text((here / 'prompt.txt').read_text(encoding='utf-8').format(
    zip=kit.name, bytes=kit.stat().st_size, sha=digest), encoding='utf-8')
print(kit.name, kit.stat().st_size, digest, sha(files['manifest.json']))
