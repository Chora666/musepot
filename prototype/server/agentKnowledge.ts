import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { ChatMode } from '../shared/model.ts';
import type { Context } from '../shared/workspaceAgent.ts';

import { directionMention } from '../shared/agentDirection.ts';
import { Plan } from '../shared/workspaceAgent.ts';

export const fingerprint = (data:unknown) => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const {workspace}=JSON.parse(readFileSync(new URL('../../docs/agent-skill-index.json',import.meta.url),'utf8'));
const {core,version,modules,actions}=workspace as {
  core:string; version:string; modules:{id:string;label:string;pages:string[];pattern:string;digest:string}[];
  actions:Record<string,string>
};
export const agentIndex=modules.map(m=>({...m,version}));
const cache = new Map<string,string>();
export function knowledge(id:string){
  const found=agentIndex.find(row=>row.id===id);
  if(!found||!/^[a-zA-Z]+$/.test(id))throw Error('Unknown module');
  const body=cache.get(id)??readFileSync(new URL('../../docs/agent/'+id+'.md',import.meta.url),'utf8').trim();
  if(createHash('sha256').update(body).digest('hex')!==found.digest)throw Error('Invalid module');
  cache.set(id,body);
  return {id,version,digest:found.digest,body};
}
export function plansFor(c:Context){
  const keys=c.projectId?['rename','shots','roughCut']:[];
  if(c.canvasId)keys.push('cards','connect','disconnect');
  return keys.map(id=>({id,label:actions[id]}));
}
export function planSchema(c:Context,id:string){
  const schema=Plan.options.find(x=>x.shape.kind.value===id);
  if(!schema||!plansFor(c).some(k=>k.id===id))throw Error('Unknown plan');
  return schema.toJSONSchema();
}
export function routeAgent(c:Context,text:string,mode:ChatMode){
  const matches=agentIndex.filter(g=>new RegExp(g.pattern,'i').test(text));
  const local=agentIndex.find(g=>g.pages.includes(c.page));
  const ids=new Set<string>();
  if(matches.some(g=>g.id==='package'))ids.add('package');
  if(matches.some(g=>g.id==='longVideo'))ids.add('longVideo');
  if(matches.some(g=>g.id==='editing'))ids.add('editing');
  if(c.useDirection||directionMention(text)||matches.some(g=>g.id==='direction'))ids.add('direction');
  for(const entry of matches)ids.add(entry.id);
  if(c.buttons.some(b=>b.key==='edit')&&!ids.size)ids.add('editing');
  if(c.buttons.some(b=>b.key==='longVideo'&&!b.enabled)&&!ids.size)ids.add('longVideo');
  if(c.buttons.some(b=>b.key==='generate')&&!ids.size)ids.add('production');
  if(local&&!ids.size)ids.add(local.id);
  const modules=[...ids].slice(0,2).map(knowledge);
  const quick=!c.useDirection && mode==='chat' && /怎么|为什么|为何|哪里|如何|能否|是什么|在哪|how|where|why|what is/i.test(text) && !/(历史消息|之前|上次|记得|回忆|previously|last time|recall|remember|帮我|请把|创建|新建|整理|批量|重命名|改名|生成一|查询|状态|进度|失败|重试|status|几条|多少|列出|分析|制作|剪成|做一|create|list|rename|organize|make|build|analy[sz]e)/i.test(text);
  return {core,version,modules,quick};
}
