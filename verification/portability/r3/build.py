"""Build the standalone combined experiment from an allowlist, outside the release."""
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
if version != '1.0.23' or len(index['server']) != 6:
    raise SystemExit('Revalidate this experiment before changing the version or inventory.')
prefix = f'MusePot-v{version}-Combined-Probe-R3'
kit = out / (prefix + '.zip')
prompt = out / (prefix + '-提示词.txt')
folder = 'verification/portability/'


def sha(data):
    return hashlib.sha256(data).hexdigest()


files = {}
inventory = []


def add(name, role, source=None):
    data = (source or repo / name).read_bytes()
    if name in files:
        raise SystemExit('Duplicate entry')
    inventory.append(dict(path=name, bytes=len(data), sha256=sha(data), role=role))
    files[name] = data


for item in index['server']:
    name = 'prototype/install/' + item['path']
    add(name, 'server')
    if sha(files[name]) != item['sha256'] or len(files[name]) != item['bytes']:
        raise SystemExit('Inventory changed ' + name)
for path in ['probe.mjs', 'media/probe.mjs', 'media/sdk-contract.ts', 'combined/guards.mjs', 'r3/store.mjs', 'r3/server.mjs']:
    add(folder + path, 'server')
add(folder + 'combined/client.mjs', 'client')
for path in ['check.mjs', 'selftest.mjs']:
    add(folder + 'r3/' + path, 'offline')
for path in ['README.md', 'evidence-template.json']:
    add(path, 'offline', here / path)
add('LICENSE', 'offline')
manifest = dict(kind='combined-zero-v3', version=version, files=inventory)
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
