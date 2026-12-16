// Local, read-only viewer. The host can serve the same small snapshot from a private action.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {installationData,snapshot,steps} from './progress.mjs';

const file = process.argv[2];
const checker = fileURLToPath(new URL('../../tools/muse-check.mjs',import.meta.url));
const version = JSON.parse(readFileSync(new URL('../../version.json',import.meta.url))).revision;
if (!file) throw Error('node prototype/install/preview.mjs <private-report.json> | --sample');
const sample = file === '--sample';
const html = new URL('index.html',import.meta.url);
const language = process.argv[3] ?? '';
if (!['','zh','en'].includes(language)) throw Error('Expected zh or en');
const start = Date.now();
const example = {checks:[{id:'I1',preparation:{mode:'parallel',tasks:['done','done','done']}}],progress:steps.slice(0,5).map((step,i)=>({
  at:new Date(start-(4-i)*61000).toISOString(),step,item:i===4?'F12':'阶段结论',
  result:i===4?'进行中':'通过',evidence:'sample',counts:'0',next:'sample'
}))};
let previous, cached;
function readProgress() {
  if(sample) return snapshot(example);
  const raw = readFileSync(file,'utf8');
  if(raw === previous) return cached;
  const report = JSON.parse(raw);
  if(report.version !== version) throw Error('Wrong revision');
  const end = report.progress.at(-1);
  const installation = Object.values(report.services??{}).every(row=>row.production==='未测');
  const args=installation?[checker,'--installation',resolve(file)]:[checker,resolve(file)];
  const verified = end?.step === '4' && end.item === '阶段结论' && end.result === '通过' &&
    spawnSync(process.execPath,args,{stdio:'ignore',timeout:8000}).status === 0 &&
    readFileSync(file,'utf8') === raw;
  cached = installationData(report,'installing',verified);
  previous = raw;
  return cached;
}
const server = createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  if (req.headers.host !== '127.0.0.1:'+server.address().port || req.method !== 'GET') return res.writeHead(403).end();
  if (req.url === '/') return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(
    readFileSync(html,'utf8').replace('name="musepot-language" content=""',`name="musepot-language" content="${language}"`));
  if (req.url === '/view.mjs') return res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'}).end(
    readFileSync(new URL('view.mjs',html)));
  if (req.url !== '/progress.json') return res.writeHead(404).end();
  try {
    const data = readProgress();
    res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({...data,sample}));
  } catch { res.writeHead(503).end(); }
});
server.listen(0,'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port+'/'));
