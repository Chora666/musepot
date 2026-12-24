"""Standalone experiment archive, separate from a tagged installation release."""
from hashlib import sha256
from pathlib import Path
import json, subprocess, sys, tempfile, zipfile

here=Path(__file__).resolve().parent
root=here.parents[2]
if json.loads((root/'version.json').read_text())['revision']!='1.0.23':
    sys.exit('unexpected revision')
out=Path(sys.argv[1])
files={}
def add(name,path):
    if name in files or path.is_symlink() or not path.is_file():
        raise ValueError(name)
    files[name]=path.read_bytes()

with tempfile.TemporaryDirectory() as tmp:
    work=Path(tmp)
    core=work/'core'
    run=work/'run'
    subprocess.run(['node',here/'bundle.mjs',core],check=True)
    subprocess.run(['node','--experimental-sqlite',here/'handler.test.mjs',core,run],check=True)
    subprocess.run([sys.executable,'-B',here/'compare.py',run],check=True)
    add('host/server/src/core.mjs',core/'core.mjs')
    add('source-hashes.json',core/'source-hashes.json')
for name in ['server/src/actions.ts','server/src/target.ts','server/src/core.d.mts','client/src/App.tsx','schema.sql']:
    add('host/'+name,here/name)
for name in ['README.md','handler.test.mjs','mock.mjs','compare.py','unpack.py','runner.mjs','runtime.mjs','zip.mjs','bundle.mjs']:
    add('verification/portability/business/'+name,here/name)
add('README.md',here/'README.md')
for name in ['version.json','docs/reference-data.json','verification/README.md','verification/host-adapter/ASK-MUSE.md',
             'verification/scenarios/cases.json','verification/fixtures/input.json','verification/expected/results.json',
             'verification/scripts/sidechat.py','verification/scripts/transport.py','verification/scripts/verify.mjs',
             'verification/reports/README.md','node_modules/zod/LICENSE','LICENSE']:
    add(name.replace('node_modules/zod/LICENSE','licenses/zod.txt'),root/name)
files['SHA256SUMS']=''.join(sha256(data).hexdigest()+'  '+name+'\n' for name,data in sorted(files.items())).encode()
for data in files.values():
    if b'/Users/' in data or b'/private/var/' in data:
        raise ValueError('private path')
with zipfile.ZipFile(out,'x') as kit:
    for name,data in sorted(files.items()):
        kit.writestr(zipfile.ZipInfo(name),data,compress_type=zipfile.ZIP_DEFLATED)
print(out.name,out.stat().st_size,sha256(out.read_bytes()).hexdigest())
print('core',sha256(files['host/server/src/core.mjs']).hexdigest())
prompt=(here/'prompt.txt').read_text().replace('@SHA@',sha256(out.read_bytes()).hexdigest()).replace('@SIZE@',str(out.stat().st_size)).replace('@CORE@',sha256(files['host/server/src/core.mjs']).hexdigest())
with out.with_name(out.stem+'-提示词.txt').open('x') as f:
    f.write(prompt)
