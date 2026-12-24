// Convert a sealed owner's receipt into draft rows. Host identity, branch validity,
// actual limitations and feature evidence still require independent review.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {serviceFeatures} from '../prototype/install/services.mjs';
import {verifyAcceptanceMedia,verifyCompiled} from '../tools/space-host.mjs';

const folder=resolve(process.argv[2]);
const read=file=>JSON.parse(readFileSync(resolve(folder,file),'utf8'));
const report=read('MUSE-REPORT.json');
assert.equal(report.frontend.layout,'acceptance');
verifyCompiled(report,folder,'acceptance');
const state=read('service-readback.json');
assert.equal(state.state,'sealed');
assert.equal(state.build,report.build);
assert.equal(state.calibration,1);
assert.equal(state.applicationAttempts,0);
assert.equal(state.platformDispatchCount,null);
assert.equal(state.entryReady,false);
assert.equal(state.business,403);
assert.equal(state.officialBusiness,403);
const {routes,target,history,seq}=state.services;
assert.equal(history,24);
assert(seq>0&&seq<state.seq&&target!==report.target&&target.startsWith('service-copy-'));
const result={};
for(const [id,feature] of Object.entries(serviceFeatures)){
  const {probe,bytes,argsSha256,status}=routes[id];
  const evidence='service-readback.json#services.routes.'+id;
  const row={feature,build:state.build,evidence,dispatchCount:state.applicationAttempts,production:'未测',approval:'',liveEvidence:''};
  verifyAcceptanceMedia(id,routes[id]);
  if(probe===null){
    assert.equal(status,501);
    const contract=routes[id].contract;
    result[id]={...row,status:'未实现',handler:'',binding:'',beforeDispatch:false,probe:null,
      blocked:id+(contract?' 请求、授权、项目与版本或顺序校验通过，缺少直连提供方，501 未到调用边界':' 在本构建无可用绑定，501 未到调用边界'),next:'核实 '+id+' 的宿主能力与授权后单独复验'};
    continue;
  }
  assert.equal(probe.branch,id);
  assert.equal(probe.stopAt,'beforeCall');
  assert.equal(probe.dispatchCount,0);
  assert(bytes>0&&/^[a-f0-9]{64}$/.test(argsSha256));
  const binding=id==='image'?'ctx.tool.generate_media':'ctx.inference.complete';
  result[id]={...row,status:'已接通',handler:'adapter.ts nativeBindings / '+id,binding,
    beforeDispatch:true,blocked:'',next:'',probe:{...probe,target,build:state.build,validInput:true,
      argsEvidence:evidence+'.argsSha256',stopEvidence:evidence+'.probe.stopAt'}};
}
console.log(JSON.stringify(result,null,2));
