"""Offline review. No platform receipt is issued."""
import base64, hashlib, json, os, subprocess, sys, tempfile
from pathlib import Path

os.umask(0o077)
here=Path(__file__).resolve().parent
root=here.parent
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

tag=read(root/'hatch/binding.json')['tag']
profile=read(folder/'profile.json')
pre,run,reopen=[read(folder/('proof-'+name+'.json')) for name in ('observe','run','reopen')]
log=run['log']
session=pre['inspect']['session']
target=profile['target']
check(profile['build']==tag and profile['entryReady'] is False,'profile')
check(pre==log['before'] and pre['inspect']['state']=='owner-empty' and pre['audit']['total']==0,'precondition')
sample=root/'docs/reference-data.json'
tables,_,_,manifest_hash=upload(read(sample))
check(session==json.loads(log['begin']['session'])==dict(revision=read(root/'version.json')['revision'],target=target,build=tag,
    runId=session['runId'],suite=suite_hash(),sampleSha256=digest(sample.read_bytes()),
    manifestSha256=manifest_hash,tablesSha256=digest(tables)),'mixed upload session')
calls=[]
def event(x):
    key=x['call']
    check(len(key)==64 and all(c in '0123456789abcdef' for c in key) and key not in calls,'invalid or duplicate invocation')
    calls.append(key)
event(log['begin'])
event(log['commit'])
raw_report=log['commit']['report']
report_hash=digest(raw_report.encode())
r=json.loads(raw_report)
check(log['commit']['phase']=='finished' and r['session']==session and r['target']==target and r['build']==tag,'commit')
check(r['blocked'] is None and r['entryReady'] is False and r['platformDispatchCount'] is None,'suite blocked')
for data in [pre,run,reopen]:
    for k in ['inspect','state','audit']:
        event(data[k])
    for item in [data['inspect'],data['audit']]:
        check(item['session']==session and item['installationRows']==0 and item['entryReady'] is False and
              item['platformDispatchCount'] is None,'scope or gate')
        if data is pre:
            check(all(type(item['counts'][key]) is int and item['counts'][key]==0 for key in read(sample)['tables']),'nonempty')
        else:
            check(item['counts']==run['audit']['counts'] and item['counts']['projects']>0,'counts changed')
            check(item['reportSha256']==report_hash and item['state']=='finished','terminal state')
    if data is not pre:
        check(data['state']['report']==raw_report and data['state']['phase']=='finished','report mismatch')
    check(data['inspect']['media']==pre['inspect']['media'],'unstable media')
check(reopen['check']['session']==session and reopen['check']['reportSha256']==report_hash,'export changed')
event(reopen['check'])
check(len(reopen['partCalls'])==sum(r['parts'].values()),'parts')
for key in reopen['partCalls']:
    event({'call':key})
offline=json.loads(subprocess.check_output(['node','--experimental-sqlite',here/'check.mjs',here],cwd=root))
check(pre['inspect']['media']==offline['media'],'synthetic sink mismatch')
bundle=reopen
check(run['state']['seq']==reopen['state']['seq']==r['guards']['after']+1 and
      r['guards']['foreignTarget']==403 and r['guards']['batch']==400 and r['guards']['before']==r['guards']['after'],'guard')
for ack in log['acks']:
    event(ack)
    ack.pop('call')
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
check(len(acks)==21 and acks==log['acks'],'fragment acknowledgement')
with tempfile.TemporaryDirectory() as tmp:
    path=Path(tmp)
    (path/'report.json').write_text(json.dumps(r),encoding='utf-8')
    for key in ['B01','B07']:
        (path/key).write_bytes(base64.b64decode(bundle['artifacts'][key],validate=True))
    subprocess.run([sys.executable,'-B',here/'compare.py',path],check=True)
print('Matched',len(calls),'application call digests, 21 fragments, 6 synthetic sinks and two readbacks. Platform attestation unknown.')
