// One instance per action. Wire every forbidden application exit to deny.
// No credential, SDK method or transport is accepted by this module.
const meters=new WeakSet();
export async function createBoundary(meter){
  // Same increment & read functions, isolated calibration bucket per invocation.
  async function block(bucket){
    await meter.increment(bucket);
    return false;
  }
  if(await meter.read('calibration')!==0 || await block('calibration')!==false ||
    await meter.read('calibration')!==1)throw Error('Dispatch calibration failed');
  let denied=false;
  const boundary=Object.freeze({
    async deny(){
      denied=true;
      return block('application');
    },
    async read(){
      const attempts=await meter.read('application');
      return {calibration:1,rejected:true,attempts:denied && attempts===0?null:attempts};
    }
  });
  meters.add(boundary);
  return boundary;
}

export async function measure(host){
  if(!meters.has(host.boundary))return null;
  const {attempts}=await host.boundary.read();
  return attempts===0?0:null;
}

// Evaluate evidence from the adapter. A SQL error alone never proves affinity.
export const transactionReady=t=>['native','dedicated'].includes(t?.mode) &&
  t.boundRead===true && t.rollback===true && t.independentRead===true;

export function closedAfterRevoke(r){
  const v=r.evidence.revocation;
  return !!v && typeof r.scopeDigest==='string' && /^[a-f0-9]{64}$/.test(r.scopeDigest) && v.scopeDigest===r.scopeDigest && v.control==='revoked' &&
    (v.gate==='closed'||(!r.backend.length && v.gate==='never-created')) &&
    v.readOnly===true && Number.isSafeInteger(v.revokedAtCall) && v.revokedAtCall>0 &&
    Number.isSafeInteger(v.readAtCall) && v.readAtCall>v.revokedAtCall;
}

export const reasons=['identity','build','storage','dispatch','transactions','revocation','sdk','interrupted','expired','audit','access','inventory'];
const plan=[['closed','seed','put'],['resume','reopen'],['verify','seal']];
for(const phase of plan.flat())reasons.push(phase+'.blocked',phase+'.failed');

export function roundStates({backend,media,blocked}){
  return plan.map(phases=>{
    const rows=backend.filter(p=>phases.includes(p.phase));
    const receipts=media.filter(p=>phases.includes(p.phase));
    const invalid=receipts.some(p=>!['put','reopen'].includes(p.phase)||p.channel!=='owner-page-same-origin'||
      p.bytes!==64||typeof p.sha256!=='string'||!/^[a-f0-9]{64}$/.test(p.sha256)||p.sha256!==media[0].sha256);
    const issues=blocked.filter(code=>phases.includes(code.split('.')[0]));
    if(invalid||rows.some(p=>p.ok!==true||['put','reopen'].includes(p.phase))||issues.some(code=>code.endsWith('.failed')))return 'failed';
    const n=new Set([...rows,...receipts].map(p=>p.phase)).size;
    if(n!==rows.length+receipts.length)return 'failed';
    if(issues.length)return n?'partial':'blocked';
    return n===phases.length?'ok':n?'partial':'not_run';
  });
}
