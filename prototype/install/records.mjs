// Shared by the reference database and the private workspace action.
// Each table also has id, created_at, updated_at and nullable deleted_at.
export const TABLES = /** @type {const} */ ({
  idea_categories: { name: 'text', color: 'text', sort: 'real' },
  ideas: { text: 'text', title: 'text', category: 'text', status: 'text', pinned: 'bool', tags: 'json', images: 'json', audio: 'text', scope_project_id: 'text' },
  idea_links: { a_id: 'text', b_id: 'text' },
  project_ideas: { project_id: 'text', idea_id: 'text', note: 'text' },
  series: { title: 'text', logline: 'text' },
  projects: { direction: 'json', series_id: 'text', title: 'text', type: 'text', stage: 'text', cover: 'text', overview: 'json', story: 'text', source_idea_id: 'text', last_opened_at: 'int', resume: 'json' },
  story_versions: { project_id: 'text', story: 'text' },
  outline_nodes: { project_id: 'text', sort: 'real', title: 'text', location: 'text', characters: 'text', event: 'text', emotion: 'text', function: 'text', duration: 'real', idea_ids: 'json', collapsed: 'bool' },
  script_elements: { project_id: 'text', outline_id: 'text', sort: 'real', kind: 'text', text: 'text' },
  shots: { title: 'text', canvas_group: 'json', studio: 'json', chosen: 'text', project_id: 'text', sort: 'real', duration: 'real', visual: 'text', shot_size: 'text', camera_move: 'text', action: 'text', dialogue: 'text', sound: 'text', music: 'text', transition: 'text', ai_prompt: 'text', note: 'text', sound_asset_ids: 'json', outline_id: 'text', review_token: 'text' },
  bible_entries: { owner_type: 'text', owner_id: 'text', section: 'text', title: 'text', body: 'text', images: 'json' },
  assets: { kind: 'text', title: 'text', body: 'text', tags: 'json', files: 'json' },
  canvases: { title: 'text', project_id: 'text', viewport: 'json' },
  canvas_nodes: { canvas_id: 'text', type: 'text', x: 'real', y: 'real', w: 'real', h: 'real', title: 'text', data: 'json', origin_key: 'text', source_snapshot: 'json' },
  canvas_edges: { canvas_id: 'text', from_id: 'text', to_id: 'text', kind: 'text', ord: 'int', reference: 'json' },
  gen_tasks: { canvas_id: 'text', node_id: 'text', mode: 'text', status: 'text', input: 'json', error: 'text', attempts: 'int', provider: 'text', result_node_ids: 'json' },
  takes: { from_shot: 'bool', shot_id: 'text', node_id: 'text', chat_id: 'text', canvas_id: 'text', output_id: 'text', file: 'text', poster: 'text', spec: 'json', status: 'text', options: 'json', stage: 'text', delivery: 'json', actual_seconds: 'real', expected: 'json', checkpoint: 'json' },
  files: { name: 'text', mime: 'text', size: 'int', path: 'text', sha256: 'text' },
  // 侧栏 Muse 对话：对话不按画布分开；消息里的引用是发送时的快照
  conversations: { title: 'text', mode: 'text' },
  messages: { memory: 'json', context: 'json', conversation_id: 'text', role: 'text', text: 'text', refs: 'json', status: 'text', stage: 'text', task_id: 'text', request_id: 'text', reply_to: 'text', reply: 'json', applied: 'json', error: 'text' },
});

export const DEFAULTS = {
  ideas: { text: '', category: '其他', status: '未整理', pinned: false, tags: [], images: [] },
  projects: { title: '未命名项目', type: '其他', stage: '概念', overview: {}, story: '' },
  outline_nodes: { title: '', location: '', characters: '', event: '', emotion: '', function: '', idea_ids: [], collapsed: false },
  script_elements: { kind: 'action', text: '' },
  shots: { visual: '', shot_size: '', camera_move: '', action: '', dialogue: '', sound: '', music: '', transition: '', ai_prompt: '', note: '', sound_asset_ids: [] },
  bible_entries: { title: '', body: '', images: [] },
  assets: { title: '', body: '', tags: [], files: [] },
  canvases: { title: '未命名画布' },
  canvas_nodes: { title: '', data: {}, w: 260, h: 180 },
  canvas_edges: { kind: 'ref', ord: 0 },
  gen_tasks: { status: 'queued', attempts: 0, result_node_ids: [] },
  conversations: { title: '新对话', mode: null },
  messages: { text: '', refs: [], status: 'pending', applied: {} },
};

// Install once in a new private store. Existing workspaces require an explicit migration.
export const recordsDDL = `CREATE TABLE IF NOT EXISTS musepot_records (
  workspace TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, value TEXT NOT NULL,
  PRIMARY KEY(workspace,kind,id)
)`;

// query runs on the host's current transaction and returns an array of rows.
export function sqliteRecords(query, scope) {
  const workspace=JSON.stringify([scope.user,scope.target]);
  const where=' FROM musepot_records WHERE workspace=? AND kind=?';
  return {
    async get(kind,id){
      const [row]=await query('SELECT value'+where+' AND id=?',[workspace,kind,id]);
      return row ? JSON.parse(row.value) : null;
    },
    async list(kind,filter={}){
      const args=[workspace,kind];
      let sql='SELECT value'+where;
      for(const [key,value] of Object.entries(filter)){
        if(!/^[a-z_]+$/.test(key))throw Error('Invalid column');
        sql+=" AND json_extract(value, ?) IS ?";
        args.push('$.'+key,typeof value==='boolean'?Number(value):value);
      }
      return (await query(sql+' ORDER BY rowid',args)).map(row=>JSON.parse(row.value));
    },
    async put(kind,id,value){
      await query('INSERT INTO musepot_records VALUES (?,?,?,?) ON CONFLICT(workspace,kind,id) DO UPDATE SET value=excluded.value',
        [workspace,kind,id,JSON.stringify(value)]);
    },
    async remove(kind,id){
      await query('DELETE'+where+' AND id=?',[workspace,kind,id]);
    }
  };
}

export function requireValue(ok,status,message){
  if(!ok)throw Object.assign(Error(message),{status,publicMessage:message});
}

export const newId=()=>crypto.randomUUID().replaceAll('-','').slice(0,16);

// Create once per dedicated connection. Keep parallel file reads and writers
// from opening overlapping transactions on the same connection.
export function sqliteStore(query,readGate){
  let queue=Promise.resolve();
  return {
    transaction(scope,run){
      const result=queue.then(async()=>{
        await query('BEGIN IMMEDIATE',[]);
        try{
          const gate=await readGate(scope,query);
          const entryReady=gate?.entryReady===true&&
            ['user','target','version','build'].every(k=>gate[k]===scope[k]);
          const value=await run({...sqliteRecords(query,scope),entryReady});
          await query('COMMIT',[]);
          return value;
        }catch(error){
          await query('ROLLBACK',[]);
          throw error;
        }
      });
      queue=result.catch(()=>{});
      return result;
    }
  };
}

// For small workspaces only. The host must bind the scope, gate and sequence
// in the same conditional UPDATE that replaces body and returns the new seq.
export function conditionalStore(load,commit){
  const copy=value=>JSON.parse(JSON.stringify(value));
  return {async transaction(scope,run){
    const row=await load(scope);
    requireValue(row?.entryReady===true&&['user','target','version','build'].every(k=>
      typeof scope?.[k]==='string'&&scope[k].trim()&&row[k]===scope[k]),403,'Workspace unavailable');
    const {seq,body}=row;
    requireValue(Number.isSafeInteger(seq)&&seq>=0&&seq<Number.MAX_SAFE_INTEGER&&typeof body==='string',500,'Invalid snapshot');
    const records=JSON.parse(body);
    requireValue(Array.isArray(records),500,'Invalid records');
    const find=(kind,id)=>records.findIndex(r=>r.kind===kind&&r.id===id);
    let dirty=false,limit=480*1024;
    const result=await run({
      entryReady:true,
      // Ordinary writes stop earlier, so a full workspace can still delete.
      spare(){limit=512*1024;},
      async get(kind,id){return copy(records[find(kind,id)]?.value??null);},
      async list(kind,where={}){
        return records.filter(r=>r.kind===kind&&Object.entries(where).every(([k,v])=>
          (r.value[k]??null)===v)).map(r=>copy(r.value));
      },
      async put(kind,id,item){
        const i=find(kind,id);
        records[i<0?records.length:i]={kind,id,value:copy(item)};
        dirty=true;
      },
      async remove(kind,id){
        const i=find(kind,id);
        if(i>=0){records.splice(i,1);dirty=true;}
      }
    });
    if(dirty){
      const next=JSON.stringify(records);
      const size=value=>new TextEncoder().encode(value).length;
      requireValue(size(next)<=limit||next.length<body.length&&size(next)<=size(body),413,'Snapshot too large');
      requireValue(await commit(scope,seq,next)===seq+1,409,'Workspace changed');
    }
    return result;
  }};
}

// Server-only, after manifest, file and table validation. A round's receipt and
// the imported rows share the same compare-and-swap, including a no-op reimport.
export function importTables(store,scope,rows,session,importRound){
  requireValue(typeof session==='string'&&session.length>0&&Number.isSafeInteger(importRound)&&importRound>0,400,'Invalid import');
  return store.transaction(scope,async tx=>{
    const key=session+':'+importRound;
    const previous=await tx.get('_imports',key);
    const idMap={};
    for(const {kind,id,value} of rows){
      requireValue(Object.hasOwn(TABLES,kind)&&typeof id==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(id)&&value?.id===id,422,'Invalid record');
      const map=idMap[kind]??={};
      requireValue(!Object.hasOwn(map,id),422,'Duplicate record');
      const old=await tx.get(kind,id);
      if(old)requireValue(JSON.stringify(old)===JSON.stringify(value),409,'Import collision');
      else{
        requireValue(!previous,409,'Previously imported row missing');
        await tx.put(kind,id,value);
      }
      map[id]=id;
    }
    const receipt={importRound,committed:true,idMap};
    if(previous)requireValue(JSON.stringify(previous)===JSON.stringify(receipt),409,'Import differs');
    else await tx.put('_imports',key,receipt);
    return receipt;
  });
}
