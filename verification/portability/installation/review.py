"""Independent, offline review of the private, combined acceptance downloads."""
from uuid import UUID
import base64, hashlib, json, os, subprocess, sys, tempfile
from pathlib import Path

os.umask(0o077)
here=Path(__file__).resolve().parent
root=here.parent
if not (root/'verification/scripts/transport.py').is_file():
    sys.exit('Run the verifier from a prepared candidate')
sys.path.insert(0,str(root/'verification/scripts'))
from transport import suite_hash, upload
folder=Path(sys.argv[1])
def read(path):
    if path.stat().st_size>4*1024*1024:
        sys.exit('unexpected size')
    return json.loads(path.read_bytes())
def check(ok,reason):
    if not ok:
        sys.exit(reason)
def digest(b):
    return hashlib.sha256(b).hexdigest()

def layout(log):
    check(log.get('about') and log['homeWidth']>log['withAgent']>0 and abs(log['gap']-6)<=1,'homeAgent')
    cards=log['cards']
    check([c['index'] for c in cards]==[0,1,2,3] and all(c['illustrated'] and c['width']>0 and c['height']>0 and
          abs(c['width']-cards[0]['width'])<=1 and abs(c['height']-cards[0]['height'])<=1 for c in cards)
          and cards[0]['x']==cards[2]['x']<cards[1]['x']==cards[3]['x']
          and cards[0]['y']==cards[1]['y']<cards[2]['y']==cards[3]['y'],'projectCards')
    check(log.get('collapsed') and log.get('returned') and log['nodes']==[0,1,2,3] and log['editorGap']>=-1,'canvasMenu')
    template=read(root/'prototype/templates/narrative/suspense.json')
    check(log.get('afterTemplate') and log['rules']==[item['zh'] for item in template['rules'].values()],'templateCT002')
    return cards

tag=read(root/'hatch/binding.json')['tag']
service=read(folder/'service-readback.json')
if sys.argv[2:]==['--pages']:
    # One fresh page can confirm layout and sample content, never a full handoff.
    fresh=read(folder/'fresh-read.json')
    profile=read(folder/'profile.json')
    check(profile['target']==service['hostTarget']==fresh['target'] and
          profile['build']==tag==service['build']==fresh['build'] and service['state']=='sealed' and
          service['entryReady'] is False and fresh['serviceTarget']==service['services']['target'] and
          fresh['seq']<service['seq'] and fresh['readback']['entryReady'] is False,'unrelated page')
    p=fresh['proof']
    check(p['mode']=='fresh-read' and p['bytes']==131329 and
          p['sha256']==digest(bytes((i*31+17)%251 for i in range(131329))) and
          p['project'] and p['idea'] and all(p[k]==1 for k in ['history','scenes','shots','script','canvas']),'sample')
    layout(fresh['log'])
    print(json.dumps(dict(scope='partial-page-observation',layout=['homeAgent','projectCards','canvasMenu','templateCT002'],
        sampleBytes=p['bytes'],unverified=['reopen','business'],formal=False)))
    sys.exit(2)
original=read(folder/'write-read.json')
fresh=read(folder/'fresh-read.json')
bundle=read(folder/'combined-backend.json')
r=bundle['report']
target=service['hostTarget']
copy=service['services']['target']
check(service['state']=='sealed' and service['entryReady'] is False and
      service['officialBusiness']==service['business']==403 and service['installation']==200 and
      service['applicationAttempts']==0 and service['calibration']==1 and service['platformDispatchCount'] is None,'unsealed')
check(all(x['build']==tag for x in [service,original,fresh,bundle,r]) and
      all(x['target']==target for x in [original,fresh,bundle,r]) and copy!=target and copy.startswith('service-copy-') and
      all(x['serviceTarget']==copy for x in [original,fresh,bundle]),'mixed run')
check(r['blocked'] is None and r['entryReady'] is False and r['platformDispatchCount'] is None,'suite blocked')
guards=r['guards']
check(guards['foreignTarget']==403 and guards['batch']==400 and guards['before']==guards['after'] and
      guards['after']+1==bundle['seq'],'guard evidence')
sample=root/'docs/reference-data.json'
tables,_,_,manifest_hash=upload(read(sample))
session=original['log']['session']
check(str(UUID(session['runId']))==session['runId'],'invalid run')
empty=read(folder/'owner-empty.json')
check(empty['session']==session and empty['hostTarget']==target and empty['build']==tag and
      empty['state']=='owner-empty' and empty['entryReady'] is False and empty['platformDispatchCount'] is None and
      empty['installationRows']==empty['total']==0 and len(empty['call'])==64 and
      empty['installation']==503 and empty['business']==empty['officialBusiness']==403 and
      all(empty['counts'].get(k)==0 for k in read(sample)['tables']),'missing or mixed upload session')
check(session==r.get('session')==dict(revision=read(root/'version.json')['revision'],target=target,build=tag,
    runId=session['runId'],suite=suite_hash(),sampleSha256=digest(sample.read_bytes()),
    manifestSha256=manifest_hash,tablesSha256=digest(tables)),'mixed upload session')
audit=service['audit']
check(audit['hostTarget']==target and audit['runId']==session['runId'] and len(audit['hostDigest'])==64,'sealed session mismatch')
check({k:v for k,v in audit.items() if k not in ('runId','hostDigest','hostTarget')}=={key:service[key] for key in
    ('state','build','seq','entryReady','platformDispatchCount','calibration','applicationAttempts')},'audit mismatch')
tables=read(sample)['tables']
mapping={name:{row['id']:row['id'] for row in rows} for name,rows in tables.items() if rows}
check(r.get('commits')==[dict(importRound=i,seq=i,committed=True,idMap=mapping) for i in [1,2]],'import receipts')
acks=[]
for f in read(root/'docs/reference-data.json')['files']:
    raw=base64.b64decode(f['base64'],validate=True)
    total=(len(raw)+24575)//24576
    for i in range(total):
        acks.append(dict(id=f['id'],index=i+1,sha256=digest(raw[i*24576:(i+1)*24576]),duplicate=False,
                         missing=list(range(i+2,total+1))))
check(len(acks)==21 and acks==original['log']['acks'],'fragment acknowledgement')
with tempfile.TemporaryDirectory() as tmp:
    path=Path(tmp)
    (path/'report.json').write_text(json.dumps(r),encoding='utf-8')
    for key in ['B01','B07']:
        (path/key).write_bytes(base64.b64decode(bundle['artifacts'][key],validate=True))
    subprocess.run([sys.executable,'-B',here/'compare.py',path],check=True)
p=original['proof'].copy()
check(p.pop('mode')=='write-read' and p.pop('stale')==409 and p.pop('restored') is True and
      fresh['proof']==dict(p,mode='fresh-read') and p['bytes']==131329 and p['sha256']==digest(bytes((i*31+17)%251 for i in range(131329)))
      and p['project'] and p['idea'] and all(p[k]==1 for k in ['history','scenes','shots','script','canvas'])
      and original['seq']<=fresh['seq']<service['seq'],'reopen')
check(original.get('page') and fresh.get('page') and original['page']!=fresh['page'],'same page')
log=original['log']
cards=layout(log)
print('21 fragments, isolated scope, rollback, desktop measurements, CT-002 and sample readbacks match. Check session, mount and platform evidence separately.')

# Only observations, never replace the transfer, mount and action records.
print(json.dumps(dict(
    homeAgent=f"write-read · v1.0.23 / {log['homeWidth']} → {log['withAgent']} px / {log['gap']} px",
    projectCards=f"write-read · 2×2 / {cards[0]['width']} × {cards[0]['height']} px / 4 SVG",
    canvasMenu=f"write-read · 收侧栏、四节点、编辑器间距 {log['editorGap']} px、分镜返回",
    templateCT002="write-read · 悬疑短片六条规则与原件一致，关闭后可见灯塔远景",
    reopen=f"fresh-read · 跨页面复读 {p['bytes']} 字节，SHA-256 {p['sha256']}",
    business="write-read + fresh-read · 虚构项目、灵感、镜头、写作、画布、恢复与旧修订 409，限隔离预览"
),ensure_ascii=False,indent=2))
