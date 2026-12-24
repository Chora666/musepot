"""Build the standalone, non-release experiment from the candidate working tree."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import zipfile

here = Path(__file__).resolve().parent
repo = here.parents[1]
out = Path(sys.argv[1]) if len(sys.argv) > 1 else repo.parent
inventory = json.loads(subprocess.check_output(
    ['node', 'tools/space-source.mjs', 'manifest'], cwd=repo))
version = inventory['revision']
if version != '1.0.23':
    raise SystemExit('Revalidate this experiment before changing the version.')
prefix = f'MusePot-v{version}-Backend-Probe'
kit = out / (prefix + '.zip')
prompt = out / (prefix + '-提示词.txt')
folder = 'verification/portability/'


def sha(data):
    return hashlib.sha256(data).hexdigest()


files = {}
for item in inventory['server']:
    name = 'prototype/install/' + item['path']
    data = (repo / name).read_bytes()
    if sha(data) != item['sha256'] or len(data) != item['bytes']:
        raise SystemExit('Inventory changed ' + name)
    files[name] = data
if len(files) != 6:
    raise SystemExit('Expected six original modules.')
files[folder + 'probe.mjs'] = (here / 'probe.mjs').read_bytes()
host = set(files)
for name in ['check.mjs', 'selftest.mjs']:
    files[folder + name] = (here / name).read_bytes()
for name in ['README.md', 'report-template.json']:
    files[name] = (here / name).read_bytes()
files['LICENSE'] = (repo / 'LICENSE').read_bytes()
manifest = dict(kind='backend-feasibility', version=version, files=[
    dict(path=name, bytes=len(data), sha256=sha(data), host=name in host)
    for name, data in files.items()])
files['manifest.json'] = (json.dumps(manifest, indent=2) + '\n').encode()

out.mkdir(parents=True, exist_ok=True)
if prompt.exists() or kit.exists():
    raise SystemExit('Use an empty output directory to preserve previous experiments.')
with zipfile.ZipFile(kit, 'x', compression=zipfile.ZIP_DEFLATED) as archive:
    for name, data in files.items():
        info = zipfile.ZipInfo(name)
        info.external_attr = 0o100644 << 16
        archive.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED)
digest = sha(kit.read_bytes())
prompt.write_text((here / 'prompt.txt').read_text(encoding='utf-8').format(
    zip=kit.name, bytes=kit.stat().st_size, sha=digest), encoding='utf-8')
print(kit.name, kit.stat().st_size, digest)
print(prompt.name)
