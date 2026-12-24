"""Compare observations only. Never produce install or platform receipts."""
import json, sys, hashlib
from pathlib import Path
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parent/'verification/scripts' if here.name=='acceptance' else here.parents[1]/'scripts'))
from sidechat import baseline, archive, ROOT
folder=Path(sys.argv[1])
report=json.loads((folder/'report.json').read_bytes())
expected=json.loads((ROOT/'verification/expected/results.json').read_bytes())
actual=report['results']
if report['blocked'] or set(actual)!=set(expected):
    sys.exit('incomplete '+str(report['blocked']))
snapshot=json.loads((folder/'B01').read_bytes())
def same(a,b):
    return json.dumps(a,sort_keys=True,allow_nan=False)==json.dumps(b,sort_keys=True,allow_nan=False)

if not same(baseline(snapshot),actual['B01']):
    sys.exit('B01 snapshot mismatch')
raw=(folder/'B07').read_bytes()
meta=actual['B07']
if meta['projectId']!=snapshot['tables']['projects'][0]['id']:
    sys.exit('B07 project mismatch')
if (len(raw),hashlib.sha256(raw).hexdigest())!=(meta['bytes'],meta['sha256']):
    sys.exit('B07 archive mismatch')
marker=json.loads((ROOT/'verification/fixtures/input.json').read_bytes())['marker']
actual['B07']=archive(folder/'B07',snapshot['tables']['projects'][0]['id'],marker)
bad=[k for k in expected if not same(actual[k],expected[k])]
print(json.dumps(dict(scope='observations-only',matched=len(expected)-len(bad),mismatches=bad)))
sys.exit(int(bool(bad)))
