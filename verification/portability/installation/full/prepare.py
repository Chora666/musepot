"""Private test overlay only. Retain the candidate's actual application and server."""
from pathlib import Path
from hashlib import sha256
from zipfile import ZipFile, ZIP_DEFLATED
import json, sys

here = Path(__file__).resolve().parent
repo = here.parents[3]
dest = Path(sys.argv[1])
candidate = repo.parent / 'MusePot-v1.0.23-Move-Candidate.zip'
digest = lambda data: sha256(data).hexdigest()
assert digest(candidate.read_bytes()) == '1836468f4c1135880366ed06773614decbda9d2d9fdbe234def78909484cab9a'
with ZipFile(candidate) as z:
    sums = {p:h for h,p in (s.split('  ',1) for s in z.read('SHA256SUMS').decode().splitlines())}
    def read(path):
        data = z.read(path)
        assert digest(data)==sums[path]
        return data
    data = {p[len('acceptance/'):]:read(p) for p in sums if p.startswith('acceptance/host/')
            and 'acceptance.' not in p}
    data['binding.json']=read('hatch/binding.json')
    lab=read('acceptance/host/server/src/actions.ts').decode()
    services=lab[lab.index('  verifyServices:'):lab.index('  transition:')]
    services=services.replace('灯塔末班船 · 联测','晚班列车').replace('灯塔远景','小雨摊开手里的车票。')
    actions=(here/'actions.ts').read_text().replace('  // VERIFY_SERVICES',services)
    # This pinned archive predates the makeSuite factory.
    data['host/server/src/actions.ts']=actions.replace('makeSuite(false)', 'suiteActions').replace('{makeSuite}', '{suiteActions}').encode()
    data['host/client/src/App.tsx']=(here/'App.tsx').read_bytes()
    mock=read('acceptance/mock.mjs').decode().replace("'other':'offline'","'musepot-train-target':'musepot-train-source'")
    data['mock.mjs']=mock.encode()
    data['host/parts.sql']=b'CREATE TABLE mp_transfer_parts (\n  scope TEXT NOT NULL, digest TEXT NOT NULL, base64 TEXT NOT NULL,\n  PRIMARY KEY(scope,digest)\n);\n'
    data['check.mjs']=(here/'check.mjs').read_bytes()
    data['capture.mjs']=(here/'capture.mjs').read_bytes()
    data['inventory.json']=json.dumps({k[5:]:digest(v) for k,v in data.items() if k.startswith('host/')}).encode()
assert all(b'/Users/' not in v and not k.startswith('/') and '..' not in k for k,v in data.items())
data['SHA256SUMS']=''.join(f'{digest(v)}  {k}\n' for k,v in sorted(data.items())).encode()
for k,v in data.items():
    p=dest/k
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_bytes(v)
if '--zip' in sys.argv:
    out=repo.parent/'MusePot-v1.0.23-Train.zip'
    with ZipFile(out,'w',ZIP_DEFLATED) as z:
        for k,v in sorted(data.items()):z.writestr(k,v)
    print(out.name,len(data),out.stat().st_size,digest(out.read_bytes()))
