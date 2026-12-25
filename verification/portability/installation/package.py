"""Private acceptance archive. Run after the full regression, never for a tagged release."""
from hashlib import sha256
from pathlib import Path
from subprocess import check_output
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED
import json
import sys

here = Path(__file__).resolve().parent
repo = here.parents[2]
variants = {('--review-fix1',): 'ReviewFix1', ('--review',): 'Review', ('--proof',): 'Proof', ('--signoff',): 'Signoff', (): 'Paired', ('--platform',): 'Platform', ('--admission',): 'Admission', ('--move',): 'Move'}
rc = {('--rc1',): 'RC1', ('--rc2',): 'RC2', ('--rc3',): 'RC3', ('--rc4',): 'RC4', ('--rc5',): 'RC5', ('--rc6',): 'RC6', ('--rc7',): 'RC7', ('--rc8',): 'RC8'}.get(tuple(sys.argv[1:]))
private = sys.argv[1:] == ['--private-rc']
version = json.loads((repo/'version.json').read_text())['revision']
name = 'MusePot-v'+version+'-' + ('RC1' if private else rc or variants[tuple(sys.argv[1:])]+'-Candidate')
out = repo.parent

def run(*cmd, cwd=repo):
    return check_output(cmd, cwd=cwd)

def digest(data):
    return sha256(data).hexdigest()

files = {}
for mode in ('--cached', '--others'):
    for path in run('git', 'ls-files', '-z', mode, '--exclude-standard').decode().split('\0'):
        if not path or path.startswith('verification/portability/') or path == 'docs/muse-space-field-tests.md':
            continue
        if mode == '--others' and not (path.startswith('prototype/install/hatch/') or path in {
            'docs/installation/one-click-1280.png','docs/installation/one-click-375.png','tests/private-resilience.test.mjs',
            'docs/video2-upgrade.md','prototype/server/continuation.ts',
            'prototype/src/ManualTake.tsx','prototype/tests/manual-take.mjs',
            'docs/installation/first-sync-1440.png','docs/installation/first-sync-320.png',
            'docs/installation/activation-reopen-1280.png','docs/installation/activation-reopen-375.png',
            'docs/installation/private-video-1280.png','docs/installation/private-video-375.png',
            'docs/installation/private-confirm-1280.png','docs/installation/private-confirm-375.png',
            'docs/installation/private-saved-1280.png','docs/installation/private-saved-375.png',
            'docs/installation/private-reopened-1280.png','docs/installation/private-reopened-375.png',
            'docs/installation/trial-1280.png','docs/installation/trial-375.png',
            'docs/installation/trial-saved-1280.png','docs/installation/trial-saved-375.png',
            'docs/installation/ledger-1280.png','docs/installation/ledger-375.png',
            'docs/installation/reopened-1280.png','docs/installation/reopened-375.png',
            'docs/installation/check-1280.png','docs/installation/check-375.png',
            'docs/installation/receipt-1280.png','docs/installation/receipt-375.png',
            'docs/installation/manual-1280.png','docs/installation/manual-390.png',
            'docs/installation/download-1280.png','docs/installation/download-390.png',
            'docs/installation/zh-375-disconnected.png','docs/installation/zh-1440-disconnected.png',
            'docs/installation/en-375-disconnected.png','docs/installation/en-1440-disconnected.png',
            '.gitattributes','prototype/install/business.mjs','prototype/install/records.mjs',
            'prototype/install/uploads.mjs','tools/space-host.mjs','tests/space-host.test.mjs',
            'tests/business-fixture.mjs','tests/space-business-bridge.test.mjs','tests/space-business.test.mjs'
        }):
            raise ValueError('Review new source: ' + path)
        files[path] = repo / path
report = json.loads((repo/'MUSE-REPORT.json').read_bytes())
assert report['version']==version and report==json.loads(run('node','tools/muse-check.mjs','--template'))
bundle = run('node','tools/muse-check.mjs','--bundle')
with TemporaryDirectory() as tmp:
    kit = Path(tmp)
    if private:
        run('node','tools/space-host.mjs','build',kit/'hatch')
    else:
        print(run('node', here/'prepare.mjs', tmp, *(['--proof'] if '--proof' in sys.argv else [])).decode().strip())
    for src in kit.rglob('*'):
        if src.is_file():
            files[src.relative_to(kit).as_posix()] = src
    if rc:
        files[rc+'.md'] = here/rc.lower()/'README.md'
        for doc in ('README.md','owner.md'):
            (kit/'acceptance'/doc).write_text(f'> {rc} 首装仅运行离线检查。以下隔离实验未授权，不部署、不启动。请先读根目录 {rc}.md。\n\n'+(kit/'acceptance'/doc).read_text())
    if rc or '--move' in sys.argv:
        files['acceptance/move.mjs'] = here/'move/offline.mjs'
    if rc in ('RC3','RC4','RC5','RC6','RC7','RC8'):
        files['acceptance/owner-check.mjs'] = here/('rc4' if rc in ('RC5','RC6','RC7','RC8') else rc.lower())/'owner-check.mjs'
    if rc in ('RC5','RC6','RC7','RC8'):
        files['acceptance/trial-check.mjs'] = here/'rc5/trial-check.mjs'
    if rc in ('RC6','RC7','RC8'):
        files['acceptance/activation-check.mjs'] = here/'rc6/activation-check.mjs'
    if rc in ('RC7','RC8'):
        files['acceptance/private-check.mjs'] = here/'rc7/private-check.mjs'
    files['hatch/LICENSE-zod'] = repo/'node_modules/zod/LICENSE'
    archive = kit/(name+'.zip')
    sums = []
    with ZipFile(archive,'w',compression=ZIP_DEFLATED) as z:
        z.comment = ('PRIVATE CANDIDATE '+version).encode() + ((' '+rc).encode() if rc else b'') + b' / uncommitted / base only ' + run('git','rev-parse','HEAD').strip()
        for path, src in sorted(files.items()):
            assert src.is_file() and not src.is_symlink() and not Path(path).is_absolute() and '..' not in Path(path).parts
            data = src.read_bytes()
            sums.append(f'{digest(data)}  {path}\n')
            z.writestr(path, data)
        z.writestr('SHA256SUMS',''.join(sums))
    with ZipFile(archive) as z:
        assert not z.testzip() and len(set(z.namelist()))==len(files)+1
        unpack = kit/'check'
        z.extractall(unpack)
    assert run('node','tools/muse-check.mjs','--bundle',cwd=unpack)==bundle
    verified = json.loads(run('node','tools/space-host.mjs','verify','hatch',cwd=unpack))
    assert verified['revision']==version and not verified['configured']
    if private:
        (out/(name+'.zip')).write_bytes(archive.read_bytes())
        (out/(name+'.md')).write_bytes(bundle)
        run('node','--input-type=module','-e',
            "import {writePrivateKit} from './tools/private-kit.mjs'; await writePrivateKit(...process.argv.slice(1));",
            str(out),name)
        prompt = out/(name+'-安装提示词.txt')
        header = prompt.read_text().split('\n\n',1)[0]
        body = (here/'private-rc.txt').read_text().format(version=version, tag=verified['tag'])
        prompt.write_text(header+'\n\n'+body)
        print(name, verified['tag'], archive.stat().st_size, digest(archive.read_bytes()))
        sys.exit(0)
    run('node','acceptance/capture.mjs','acceptance/host',cwd=unpack)
    print(run('node','--experimental-sqlite','acceptance/check.mjs','acceptance',cwd=unpack).decode().strip())
    if rc or '--move' in sys.argv:
        print(run('node','--experimental-sqlite','acceptance/move.mjs','hatch','offline','--product',cwd=unpack).decode().strip())
    if rc in ('RC3','RC4','RC5','RC6','RC7','RC8'):
        print(run('node','--experimental-sqlite','acceptance/owner-check.mjs','hatch','offline','--product',cwd=unpack).decode().strip())
    if rc in ('RC5','RC6','RC7','RC8'):
        print(run('node','--experimental-sqlite','acceptance/trial-check.mjs','hatch','offline','--product',cwd=unpack).decode().strip())
    if rc in ('RC6','RC7','RC8'):
        print(run('node','--experimental-sqlite','acceptance/activation-check.mjs','hatch','offline','--product',cwd=unpack).decode().strip())
    if rc in ('RC7','RC8'):
        print(run('node','--experimental-sqlite','acceptance/private-check.mjs','hatch','offline','--product',cwd=unpack).decode().strip())
    content = archive.read_bytes()
    guide = here/rc.lower() if rc else here/'proof' if '--proof' in sys.argv else here
    prompt = (guide/'prompt.txt').read_text().format(bytes=len(content),sha=digest(content))
    if '--move' in sys.argv:
        prompt = (here/'move/prompt.txt').read_text().format(bytes=len(content),sha=digest(content))
    extras = [('-测试记录表.md',(guide/'owner.md').read_bytes())] if rc else [
        ('-网页操作.md',(guide/'owner.md').read_bytes()),
        ('-zero-history.txt',(repo/'docs/zero-history.txt').read_bytes())]
    for ext, data in [('.zip',content),('.md',bundle),('-提示词.txt',prompt.encode()),*extras]:
        (out/(name+ext)).write_bytes(data)
        print(name+ext,len(data),digest(data))
