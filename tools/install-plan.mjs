// Private side-chat workspace only. The lead is the sole writer of plan.json.
import {createHash,randomUUID} from 'node:crypto';
import {lstatSync,mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const revision=JSON.parse(readFileSync(new URL('../version.json',import.meta.url))).revision;
const roles=['A','B','C'];
const sha=data=>createHash('sha256').update(data).digest('hex');
const validSource=s=>typeof s==='string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(s);
function read(file){
  const stat=lstatSync(file);
  if(!stat.isFile()||stat.nlink!==1||!stat.size)throw Error('Expected one nonempty private file');
  return readFileSync(file);
}
function load(dir){
  const p=JSON.parse(read(join(dir,'plan.json')));
  if(p.revision!==revision||!p.run||!p.target||!validSource(p.source))throw Error('Check installation identity');
  return p;
}
function verify(dir,p,id){
  const folder=join(dir,id);
  if(!lstatSync(folder).isDirectory())throw Error('Wrong module directory');
  const bytes=read(join(folder,'module.md')), raw=read(join(folder,'receipt.json'));
  const r=JSON.parse(raw);
  if(r.run!==p.run||r.source!==p.source||r.revision!==revision||r.id!==id||
     r.bytes!==bytes.length||r.sha256!==sha(bytes)||!bytes.toString().trim()||
     r.passed!==true||typeof r.test!=='string'||!r.test.trim()||
     (p.accepted[id] && p.accepted[id]!==sha(raw)))throw Error('Invalid preparation receipt '+id);
  return sha(raw);
}

export function verifyPreparation(dir,target,run,source){
  const p=load(dir);
  if(p.target!==target||p.run!==run||p.source!==source||p.mode!=='parallel'||p.ready!==true||
     !roles.every(id=>p.started.includes(id)&&p.accepted[id]===verify(dir,p,id)))throw Error('Incomplete preparation');
}

function main([cmd,dir,arg,source,option]){
  const file=join(dir,'plan.json');
  let p,dispatch=false;
  if(cmd==='init'){
    if(!arg||!validSource(source)||option && option!=='--parallel')throw Error('Expected target alias and commit or ZIP digest');
    mkdirSync(dir,{mode:0o700});
    p={revision,run:randomUUID(),target:arg,source,mode:option?'parallel':'standard',started:[],accepted:{},ready:false};
    if(option)for(const id of roles)mkdirSync(join(dir,id));
  }else{
    p=load(dir);
    if(!['start','accept','finish','fallback','status'].includes(cmd)||
       (['start','accept'].includes(cmd)&&!roles.includes(arg)))throw Error('Unknown command or module');
    if(p.mode==='parallel'){
      try{
        if(cmd==='fallback')throw Error('Manual fallback');
        if(cmd==='start'&&!p.started.includes(arg)){
          p.started.push(arg);
          dispatch=true;
        }
        if(cmd==='accept'){
          if(!p.started.includes(arg))throw Error('Unexpected receipt');
          p.accepted[arg]=verify(dir,p,arg);
        }
        if(cmd==='finish'||p.ready){
          for(const id of roles)if(!p.accepted[id]||p.accepted[id]!==verify(dir,p,id))throw Error('Missing or changed module');
          p.ready=true;
        }
      }catch(error){
        p.reason=error.code || (error instanceof SyntaxError?'Invalid JSON':error.message);
        p.mode='fallback';
        p.ready=dispatch=false;
      }
    }
  }
  writeFileSync(file+'.tmp',JSON.stringify(p,null,2),{flag:'wx',mode:0o600});
  renameSync(file+'.tmp',file);
  const preparation={mode:p.mode};
  if(p.mode==='parallel')Object.assign(preparation,{run:p.run,source:p.source,
    tasks:roles.map(id=>p.accepted[id]?'done':p.started.includes(id)?'running':'waiting')});
  console.log(JSON.stringify({preparation,run:p.run,source:p.source,revision,dispatch,ready:p.ready,reason:p.reason}));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main(process.argv.slice(2));
