"""Extract only fixed, bounded artifacts. Keep reports outside Git."""
import base64, json, os, re, subprocess, sys
from pathlib import Path
src, target = map(Path, sys.argv[1:3])
os.umask(0o077)
if src.stat().st_size>3*1024*1024:
    sys.exit('unexpected size')
data=json.loads(src.read_bytes())
report=data['report']
if (report['entryReady'] is not False or report['blocked'] is not None
        or not re.fullmatch('b16-[a-f0-9]{64}',report['build'])):
    sys.exit('invalid terminal report')
if len(sys.argv)>3 and report['build']!='b16-'+sys.argv[3]:
    sys.exit('wrong bundle')
target.mkdir()
(target/'report.json').write_text(json.dumps(report,ensure_ascii=False),encoding='utf8')
for key in ('B01','B07'):
    (target/key).write_bytes(base64.b64decode(data['artifacts'][key],validate=True))
subprocess.run([sys.executable,'-B',Path(__file__).with_name('compare.py'),target],check=True)
