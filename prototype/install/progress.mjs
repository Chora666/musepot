// Expose only summaries of one private installation. Never send the report to a page.
export const steps = ['0','1.1','1.2','1.3','2','3.1','3.2','3.3','3.4','4'];
const results = {通过:'done', 失败:'failed', 进行中:'running', 未测:'pending', 平台受限:'limited'};
const filled = value => typeof value === 'string' && value.trim();

// Server-side only. The host resolves the private report and handles release separately.
export function installationData(report, phase='installing', verified=false) {
  if (!['installing','verifying','repairing','blocked','awaitingConfirmation'].includes(phase))
    throw Error('Invalid installation phase');
  if (report.authorizationLog?.events?.some(e=>e.userChoice==='待确认')) phase='awaitingConfirmation';
  return {version:report.version, phase, entryReady:false, ...snapshot(report,verified)};
}

export function snapshot(report, verified = false) {
  const rows = steps.map(() => ({state:'waiting', at:null, items:new Map()}));
  let last = 0, current = 0, reached = 0;
  for (const [i,e] of report.progress.entries()) {
    const index = steps.indexOf(e.step), at = Date.parse(e.at);
    if (index < 0 || index > reached || !filled(e.item) || !Object.hasOwn(results,e.result) ||
        !Number.isFinite(at) || at < last || (['通过','失败'].includes(e.result) && !filled(e.evidence)))
      throw Error('进度账本记录错误 第 ' + (i+1) + ' 条');
    const row = rows[index];
    last = row.at = at;
    current = index;
    if (e.item === '阶段结论') {
      if (![e.evidence,e.counts,e.next].every(filled)) throw Error('阶段结论缺少证据、计数或下一步 ' + e.step);
      row.state = results[e.result];
      if (row.state === 'done' && [...row.items.values()].some(s=>s!=='done'))
        row.state = [...row.items.values()].includes('failed') ? 'failed' : 'pending';
      if (index === reached) reached++;
    } else {
      row.items.set(e.item,results[e.result]);
      row.state = [...row.items.values()].includes('failed') ? 'failed' : 'running';
    }
    // A recheck invalidates the previous handover until a new final conclusion.
    if (index !== 9 && rows[9].state === 'done') rows[9].state = 'waiting';
  }
  if (rows[9].state === 'done' && !verified) rows[9].state = 'pending';
  const failed = rows.findIndex(r=>r.state==='failed');
  if (failed >= 0) current = failed;
  else if (rows[current].state === 'done') {
    const next = rows.findIndex(r=>r.state==='running' || r.state==='waiting');
    current = next >= 0 ? next : rows.findIndex(r=>r.state!=='done');
  }
  const prep=report.checks?.find(row=>row.id==='I1')?.preparation;
  let preparation;
  if(prep?.mode==='parallel' && Array.isArray(prep.tasks) && prep.tasks.length===3 &&
     prep.tasks.every(state=>['waiting','running','done'].includes(state)))
    preparation={mode:'parallel',tasks:prep.tasks};
  else if(['standard','fallback'].includes(prep?.mode))preparation={mode:prep.mode};
  return {recordCount:report.progress.length, current, preparation, rows:rows.map(({state,at,items})=>({
    state,at,total:items.size,passed:[...items.values()].filter(s=>s==='done').length
  }))};
}
