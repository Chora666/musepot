"""Extract the installed modules and fictional sample for an isolated SDK recheck."""
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

out = Path(__file__).resolve().parents[5]
name = 'MusePot-v1.0.23-Move'
inputs = {'acceptance/mock.mjs', 'acceptance/move.mjs', 'docs/reference-data.json',
          'prototype/install/progress.mjs'}
with ZipFile(out / (name + '-Candidate.zip')) as source:
    names = source.namelist()
    assert len(set(names)) == len(names)
    sums = {}
    for line in source.read('SHA256SUMS').decode().splitlines():
        digest, path = line.split('  ', 1)
        assert not Path(path).is_absolute() and '..' not in Path(path).parts
        assert path not in sums and sha256(source.read(path)).hexdigest() == digest
        sums[path] = digest
    assert set(names) == set(sums) | {'SHA256SUMS'}
    data = {k: source.read(k) for k in names if k.startswith('hatch/') or k in inputs}
assert len(data) == 16 and inputs <= data.keys()
assert all(b'/Users/' not in v for v in data.values())
data['SHA256SUMS'] = ''.join(f'{sums[k]}  {k}\n' for k in data).encode()
dest = out / (name + '-Offline.zip')
with ZipFile(dest, 'w', ZIP_DEFLATED) as archive:
    for path, content in data.items():
        archive.writestr(path, content)
print(dest.name, dest.stat().st_size, sha256(dest.read_bytes()).hexdigest())
