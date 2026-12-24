// Map measured request contracts. No platform log, policy or invocation inferred.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {verifyCompiled} from '../tools/space-host.mjs';

const string=maxLength=>({type:'string',maxLength});
const payload={payload:string(500000)},phrase=string(40),session=string(1024);
const index={type:'integer',minimum:0,maximum:31};
const spec={
  musepot:['business',payload],inspect:['inspect',{}],
  suitebegin:['begin',{phrase}],
  suitechunk:['putChunk',{session,id:{...string(16),minLength:16},
    index:{type:'integer',minimum:1,maximum:4},data:{...string(32768),minLength:1}}],
  runsuite:['commit',{session,phrase}],
  suiteread:['read',{kind:{type:'string',enum:['state','B01']},index}],
  suiteexport:['export',{index}],audit:['audit',{}],
  preview:[null,payload],verifyservices:[null,{}],
  transition:[null,{op:{type:'string',enum:['start','activate','seal']},phrase}]
};

export function mapRoutes(actions,control=false,proof=false){
  const wanted=control?['musepot']:Object.keys(spec).filter(k=>!proof||spec[k][0]);
  assert.deepEqual(actions.map(a=>a.name.toLowerCase()).sort(),wanted.sort(),'unexpected, missing or duplicate actions');
  return actions.map(({name,schema})=>{
    const [role,properties]=spec[name.toLowerCase()];
    assert.equal(schema.type,'object',name);
    assert.deepEqual(Object.keys(schema.properties).sort(),Object.keys(properties).sort(),name);
    assert.deepEqual([...(schema.required??[])].sort(),Object.keys(properties).sort(),name);
    for(const [key,def] of Object.entries(properties)){
      const field={...schema.properties[key]};
      delete field.description;
      delete field.title;
      assert.deepEqual(field,def,name+'.'+key);
    }
    return {name,schema,role};
  });
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const read=(name,file)=>JSON.parse(readFileSync(join(process.argv[2],name,file+'.json')));
  const [control,lab]=['control','lab'].map(name=>{
    const profile=read(name,'profile');
    verifyCompiled(profile,join(process.argv[2],name),name==='control'?'hatch':'acceptance');
    return mapRoutes(read(name,'actions'),name==='control',process.argv[3]==='--proof');
  });
  assert.deepEqual(lab.filter(a=>a.role==='business'),control);
  console.log(JSON.stringify({scope:'request-contracts-only',control,lab,platformAttestation:null},null,2));
}
