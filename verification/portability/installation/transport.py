"""Lossless transport for Muse's 25 MB per-file ceiling. The inner ZIP is unchanged."""
from pathlib import Path
from hashlib import sha256
from zipfile import ZipFile
from math import ceil
import sys

out = Path(__file__).resolve().parents[4]
variant = {(): 'Combined-Candidate', ('--rc1',): 'RC1', ('--rc2',): 'RC2', ('--rc3',): 'RC3', ('--rc4',): 'RC4', ('--rc5',): 'RC5', ('--rc6',): 'RC6', ('--rc7',): 'RC7', ('--rc8',): 'RC8'}[tuple(sys.argv[1:])]
base = 'MusePot-v1.0.23-' + variant
data = (out/(base+'.zip')).read_bytes()
count = ceil(len(data)/24000000)
folder = out/(base+'-parts')
folder.mkdir(exist_ok=False)
names = []
blocks = []
for i in range(count):
    stem = f'{variant.split("-")[0]}-{i+1:02}-of-{count:02}'
    part = stem+'.part'
    name = stem+'.zip'
    names.append(name)
    with ZipFile(folder/name,'w') as archive:
        archive.writestr(part,data[i*24000000:(i+1)*24000000])
    with ZipFile(folder/name) as archive:
        assert archive.namelist()==[part]
        blocks.append(archive.read(part))
    size = (folder/name).stat().st_size
    assert size < 25000000
    print(name,size,sha256((folder/name).read_bytes()).hexdigest())
assert b''.join(blocks)==data
prompt = (out/(base+'-提示词.txt')).read_text()
assert sha256(data).hexdigest() in prompt
note = f'网页分卷传输。只取本次 {count} 个附件（{names[0]} 到 {names[-1]}），每个 ZIP 只有一个同名 .part 文件。按文件名序号升序二进制拼接这些 .part 得到原完整 ZIP，先核对下列总长度和 SHA-256，缺卷或不一致即停下。\n\n'
if variant in ('RC1','RC2','RC3','RC4','RC5','RC6','RC7','RC8'):
    note = '处理分卷前先阅读下文的执行风险确认要求。\n'+note
(out/(base+'-分卷提示词.txt')).write_text(note+prompt)
if variant in ('RC1','RC2','RC3','RC4','RC5','RC6','RC7','RC8'):
    paths = [out/(base+ext) for ext in ('.zip','.md','-提示词.txt','-分卷提示词.txt','-测试记录表.md')]
    paths.extend(folder/name for name in names)
    (out/(base+'-SHA256.txt')).write_text(''.join(
        f'{sha256(path.read_bytes()).hexdigest()}  {path.relative_to(out)}\n' for path in paths))
