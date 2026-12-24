"""Private transport only. Reproduce the full candidate's file tree from either verified base."""
from pathlib import Path
import sys
from hashlib import sha256
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[4]
base = root/'MusePot-v1.0.23-Install-Candidate.zip'
service = root/'MusePot-v1.0.23-Service-Candidate.zip'
current = root/'MusePot-v1.0.23-Combined-Candidate.zip'
delta = root/'MusePot-v1.0.23-Combined-Delta.zip'
assert sha256(base.read_bytes()).hexdigest() == '96a65bc741716d606e56fb186bfe577e6a39136e2d3335b766a0fa1c6c3ebfec'
assert sha256(service.read_bytes()).hexdigest() == '5353a550008c8531d905944007fd72cf1ae4f71541bee21c7809c9abc652537f'

def check(z):
    paths = sorted(z.namelist())
    assert len(set(paths)) == len(paths)
    paths.remove('SHA256SUMS')
    assert all(not Path(p).is_absolute() and '..' not in Path(p).parts for p in paths)
    listing = ''.join(f'{sha256(z.read(p)).hexdigest()}  {p}\n' for p in paths)
    assert z.read('SHA256SUMS') == listing.encode()
    return set(paths)

def manifest(z):
    return sha256(z.read('SHA256SUMS')).hexdigest()

if sys.argv[1:] == ['--paired']:
    delta = root/'MusePot-v1.0.23-Paired-Delta.zip'
    with ZipFile(current) as base_zip, ZipFile(root/'MusePot-v1.0.23-Combined-Check-Fix1.zip') as fix, \
            ZipFile(root/'MusePot-v1.0.23-Paired-Candidate.zip') as new:
        paths = check(base_zip)
        assert sorted(fix.namelist()) == ['SHA256SUMS','acceptance/check.mjs']
        assert manifest(fix) == '2748d2ba8241274469dc7b3687e9f402af3f6064e650b5ee1991ba051c2283c7'
        def original(path):
            return (fix if path in fix.NameToInfo else base_zip).read(path)
        assert ''.join(f'{sha256(original(p)).hexdigest()}  {p}\n' for p in sorted(paths)).encode() == fix.read('SHA256SUMS')
        assert paths <= check(new)
        with ZipFile(delta,'w',compression=ZIP_DEFLATED) as out:
            for path in new.namelist():
                data = new.read(path)
                if path not in paths or original(path) != data:
                    out.writestr(path, data)
        with ZipFile(delta) as patch:
            assert set(patch.namelist()) | paths == set(new.namelist())
            for path in new.namelist():
                assert (patch.read(path) if path in patch.NameToInfo else original(path)) == new.read(path)
            print(*patch.namelist(),sep='\n')
            print('files',len(patch.namelist()),'full',len(new.namelist()),'SHA256SUMS',manifest(new))
        print(delta.name,delta.stat().st_size,sha256(delta.read_bytes()).hexdigest())
    sys.exit(0)

if sys.argv[1:] == ['--review-fix1']:
    current = root/'MusePot-v1.0.23-ReviewFix1-Candidate.zip'
    delta = root/'MusePot-v1.0.23-ReviewFix1-Delta.zip'

if sys.argv[1:] == ['--review']:
    current = root/'MusePot-v1.0.23-Review-Candidate.zip'
    delta = root/'MusePot-v1.0.23-Review-Delta.zip'

if sys.argv[1:] == ['--signoff']:
    current = root/'MusePot-v1.0.23-Signoff-Candidate.zip'
    delta = root/'MusePot-v1.0.23-Signoff-Delta.zip'

if sys.argv[1:] == ['--proof']:
    current = root/'MusePot-v1.0.23-Proof-Candidate.zip'
    delta = root/'MusePot-v1.0.23-Proof-Delta.zip'

with ZipFile(base) as old, ZipFile(service) as last, ZipFile(current) as new:
    expected = check(new)
    sources = [old, last]
    for z in sources:
        assert check(z) <= expected
    with ZipFile(delta, 'w', compression=ZIP_DEFLATED) as out:
        for path in sorted(expected | {'SHA256SUMS'}):
            data = new.read(path)
            if any(path not in z.NameToInfo or z.read(path) != data for z in sources):
                out.writestr(path, data)
    with ZipFile(delta) as patch:
        assert not patch.testzip()
        for z in sources:
            assert set(z.namelist()) | set(patch.namelist()) == set(new.namelist())
            for path in new.namelist():
                assert (patch if path in patch.NameToInfo else z).read(path) == new.read(path)
        print(*patch.namelist(),sep='\n')
        print('files',len(patch.namelist()),'full',len(new.namelist()),'SHA256SUMS',manifest(new))
    size=delta.stat().st_size
    sha=sha256(delta.read_bytes()).hexdigest()
    print(delta.name,size,sha)
    preface=f"""继续本账号 v1.0.23 完整联验。附件 {delta.name} 是差量包，{size} 字节，SHA-256 {sha}。先验证摘要和安全路径。沿用本私聊留存的 Service 候选或首次完整 Install 候选，只取安装文件，绝不沿用旧回执、报告结果或空间。
基线 SHA256SUMS 文件的 SHA-256 应为 {manifest(last)}（Service）或 {manifest(old)}（Install）。逐项核对基线，在独立空目录复制清单内的原件，再覆盖差量（含 SHA256SUMS）。新 SHA256SUMS 的 SHA-256 必须为 {manifest(new)}，含清单共 {len(new.namelist())} 个文件。核对完整文件集合、每项摘要，拒绝链接、重复和越界。缺基线或不符立即停并告诉我，不从 GitHub 取件。
"""
    prompt = (Path(__file__).parent/('proof' if '--proof' in sys.argv else '')/'prompt.txt').read_text().split('\n',1)[1]
    delta.with_name(delta.stem+'-提示词.txt').write_text(preface+prompt)
