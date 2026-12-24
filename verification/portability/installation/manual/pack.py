"""Private lab artifact, never a distribution or installation package."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from hashlib import sha256
import sys
src,dest=map(Path,sys.argv[1:])
def digest(data):
    return sha256(data).hexdigest()
files={}
for f in sorted(src.rglob('*')):
    if f.is_dir():
        continue
    name=f.relative_to(src).as_posix()
    assert not f.is_symlink() and (name.startswith(('host/client/src/','host/server/src/')) or name in ('host/schema.sql','host/parts.sql','check.mjs','mock.mjs','binding.json','inventory.json','capture.mjs'))
    files[name]=f.read_bytes()
    assert b'/Users/' not in files[name]
assert len(files)==16
files['SHA256SUMS']=''.join(f'{digest(data)}  {name}\n' for name,data in files.items()).encode()
with ZipFile(dest,'x',ZIP_DEFLATED) as z:
    for name,data in files.items():
        z.writestr(name,data)
with ZipFile(dest) as z:
    assert not z.testzip() and all(z.read(k)==v for k,v in files.items())
print(dest.name,len(files),dest.stat().st_size,digest(dest.read_bytes()))
