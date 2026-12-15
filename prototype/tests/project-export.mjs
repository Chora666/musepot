import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { ZipWriter, Uint8ArrayReader, BlobReader, Uint8ArrayWriter, ZipReader } from '@zip.js/zip.js';
import { chromium, webkit } from 'playwright';

process.env.API_PORT = '0';
process.env.DATA_DIR = mkdtempSync(join(tmpdir(),'musepot-project-'));
const { seedReference } = await import('./fixture.mjs');
const { server } = await import('../server/index.ts');
const { insert, update, list, softDelete, db, FILES_DIR } = await import('../server/db.ts');
const { saveFile } = await import('../server/files.ts');
if (!server.listening) await once(server,'listening');
after(() => server.close());
const root = 'http://127.0.0.1:' + server.address().port;
const { canvas, a, b, idea } = await seedReference(root);
update('projects','train',{ resume:{tab:'canvas',canvas:canvas.id,label:'画布 · 夜班 · 光线',time:Date.now()} });
const other = insert('projects', { title:'远山来信', story:'PRIVATE' });
insert('canvases', { project_id:other.id, title:'PRIVATE' });
insert('messages', { text:'PRIVATE' });
insert('ideas', { scope_project_id:other.id, text:'PRIVATE' });
saveFile(Buffer.from('PRIVATE'), 'private.mp4', 'video/mp4');
insert('project_ideas', { project_id:'train', idea_id:idea.id });
const video = saveFile(Buffer.from('clip-a'), '../../clip.mp4', 'video/mp4');
const copy = saveFile(Buffer.from('clip-a'), 'clip.mp4', 'video/mp4');
const sound = saveFile(Buffer.from('sound-a'), 'rain.wav', 'audio/wav');
const asset = insert('assets', { kind:'sound', files:[sound.id] });
update('shots','shot0',{ sound_asset_ids:[asset.id], review_token:'PRIVATE' });
const edit = { prompt:'保留雨声', sources:[{ file:video.id, node:b.id }], review:{cuts:[{node:b.id,start:0,end:2}]} };
insert('canvas_nodes',{ canvas_id:canvas.id, type:'edit', title:'夜雨', data:{editHistory:[edit]} },'editing');
insert('canvas_nodes',{ canvas_id:canvas.id, type:'video', data:{ file:copy.id } });
insert('gen_tasks',{ node_id:b.id, canvas_id:canvas.id, status:'succeeded', input:{ references:[{url:'PRIVATE'}] } });

async function extract(blob) {
  const zip = new ZipReader(new BlobReader(blob),{useWebWorkers:false,checkSignature:true});
  const records = new Map();
  for (const e of await zip.getEntries()) {
    assert.doesNotMatch(e.filename,/\.\.|^\/|\\/);
    assert.ok(!records.has(e.filename));
    const bytes = Buffer.from(await e.getData(new Uint8ArrayWriter()));
    assert.ok(!bytes.includes('PRIVATE'));
    records.set(e.filename,bytes);
  }
  await zip.close();
  const json = name => JSON.parse(records.get(name));
  const manifest = json('manifest.json');
  for (const f of manifest.files) {
    const bytes = records.get(f.path);
    assert.equal(bytes.length,f.size);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),f.sha256);
  }
  return { records, manifest, json };
}

for (const width of [1440,375,320]) test('F16 作品封面占位及项目包下载 '+width, async t => {
  const browser = await (width===375 ? webkit : chromium).launch();
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport:{ width,height:width===1440?900:812 },locale:'zh-CN',hasTouch:width<768,isMobile:width<768 });
  p.setDefaultTimeout(7000);
  await p.addInitScript(() => { window.showSaveFilePicker = undefined; });
  await p.goto(root+'/#/projects',{waitUntil:'networkidle'});
  const btn = name => p.getByRole('button',{name,exact:true});
  const first = await btn('晚班列车').locator('.project-thumb').boundingBox();
  const second = await btn('远山来信').locator('.project-thumb').boundingBox();
  assert.deepEqual([second.x,second.width,second.height],[first.x,64,40]);
  assert.equal(first.height,40);
  const rows = await p.locator('.list-item:has(.project-thumb)').evaluateAll(rows => rows.map(row => [
    row.offsetHeight, row.querySelector('.grow').getBoundingClientRect().x,
  ]));
  assert.deepEqual(rows[0],rows[1]);
  await btn('继续 · 画布 · 夜班 · 光线').waitFor();
  assert.equal(await btn('远山来信').locator('img').count(),0);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await btn('管理 晚班列车').click();
  await btn('导出项目包').waitFor();
  if(process.env.REFERENCE && width!==320)await p.screenshot({path:'../screenshots/'+(width===375?'mobile':'desktop')+'/project-export.png',animations:'disabled'});
  const downloading = p.waitForEvent('download');
  await btn('导出项目包').click();
  const download = await downloading;
  assert.equal(download.suggestedFilename(),'晚班列车.zip');
  const { records, manifest:m, json } = await extract(new Blob([readFileSync(await download.path())]));
  assert.equal(m.format,'musepot-project');
  assert.equal(m.version,2);
  assert.equal(m.boards.length,1);
  assert.deepEqual(m.missing,[]);
  assert.equal(m.files.length,9);
  assert.equal(new Set(m.files.map(f=>f.path)).size,8);
  assert.match(records.get('README.md').toString(),/夜班 · 光线/);
  assert.equal(json('02-background/ideas.json').ideas[0].id,idea.id);
  const chosen = json('04-storyboard/shots.json')[0].chosen;
  assert.ok(json('06-production/takes.json').find(t=>t.id===chosen));
  const edge = json('05-canvas/001/edges.json')[0];
  assert.deepEqual([edge.from_id,edge.to_id,edge.ord],[a.id,b.id,0]);
  assert.deepEqual(json('05-canvas/001/nodes.json').find(n=>n.type==='edit').data.editHistory,[edit]);
  await btn('封面').click();
  assert.ok((await btn('远山来信').locator('.cover').boundingBox()).height>0);
  await btn('晚班列车').click();
  await btn('项目菜单').click();
  await btn('导出项目包').waitFor();
  if (width===1440) {
    await p.evaluate(() => {
      window.showSaveFilePicker = async ({suggestedName}) => ({
        createWritable: async () => {
          const chunks = [];
          return new WritableStream({
            write: part => chunks.push(part),
            close: () => { window.saved = [suggestedName,new Blob(chunks).size]; }
          });
        }
      });
    });
    await btn('导出项目包').click();
    await p.waitForFunction(()=>window.saved);
    const [name,size] = await p.evaluate(()=>window.saved);
    assert.equal(name,'晚班列车.zip');
    assert.ok(size>10000);
  }
  assert.equal(list('gen_tasks').length,1);
  assert.equal(list('takes').length,6);
});

test('F16 空作品、文件缺失与回收站', async () => {
  softDelete('ideas', list('ideas',{scope_project_id:other.id})[0].id);
  const url = root+'/api/projects/'+other.id+'/export.zip';
  update('projects',other.id,{story:''});
  update('canvases',list('canvases',{project_id:other.id})[0].id,{title:'空画布'});
  assert.deepEqual((await extract(await (await fetch(url)).blob())).manifest.files,[]);
  update('projects',other.id,{cover:'lost'});
  const res = await fetch(url);
  assert.equal(res.headers.get('x-missing-files'),'1');
  assert.equal((await extract(await res.blob())).manifest.missing[0].id,'lost');
  softDelete('projects',other.id);
  assert.equal((await fetch(url)).status,404);
});

test('F16 两部同名作品共享声音，改名、归档、回收、恢复均按 ID 隔离', async () => {
  const { recycle, recover } = await import('../server/recovery.ts');
  const sibling = insert('projects',{ title:'晚班列车' });
  const shot = insert('shots',{ project_id:sibling.id, visual:'另一部作品', sound_asset_ids:[asset.id] });
  const url = root+'/api/projects/'+sibling.id+'/export.zip';
  const inspect = async () => {
    const {manifest,json} = await extract(await (await fetch(url)).blob());
    assert.equal(manifest.projectId,sibling.id);
    assert.deepEqual(manifest.boards,[]);
    assert.deepEqual(manifest.files.map(f=>f.id),[sound.id]);
    assert.deepEqual(json('04-storyboard/shots.json').map(s=>s.id),[shot.id]);
    assert.deepEqual(json('06-production/takes.json'),[]);
  };
  await inspect();
  update('projects',sibling.id,{title:'独立项目',stage:'归档'});
  await inspect();
  recycle('projects',sibling.id);
  assert.equal((await fetch(url)).status,404);
  const original=await extract(await (await fetch(root+'/api/projects/train/export.zip')).blob());
  assert.ok(original.manifest.files.some(f=>f.id===sound.id));
  assert.equal(original.manifest.boards[0].id,canvas.id);
  recover('projects',sibling.id);
  await inspect();
});

const endpoint=root+'/api/projects/import';
const exportTrain=async()=>Buffer.from(await (await fetch(root+'/api/projects/train/export.zip')).arrayBuffer());
const post=async(body)=>fetch(endpoint,{method:'POST',body}).then(r=>r.json());
const hash=b=>createHash('sha256').update(b).digest('hex');
async function change(mutator){
  const {records,manifest}=await extract(new Blob([await exportTrain()]));
  mutator(records,manifest);
  const zip=new ZipWriter(new Uint8ArrayWriter(),{useWebWorkers:false,level:0});
  for(const [path,bytes] of records)await zip.add(path,new Uint8ArrayReader(bytes));
  return Buffer.from(await zip.close());
}
const old=()=>change(r=>{
  r.set('manifest.json',Buffer.from('{"format":"musepot-project","version":1}'));
  r.delete('manifest.sha256');
});

test('F18 拒绝旧版、错包、缺件、篡改与包外连线，取消和重复提交不写入',async()=>{
  const counts=()=>['projects','files','canvas_nodes','takes'].map(t=>list(t).length);
  const before=counts();
  const disk=readdirSync(FILES_DIR).sort();
  for(const [file,expected] of [
    [Buffer.from('abc'),'ZIP'],[await old(),'manifest.json.version'],
    [await change(r=>r.delete('manifest.json')),'manifest.json'],
    [await change(r=>r.set('manifest.sha256',Buffer.from('0'.repeat(64)))),'manifest.sha256'],
    [await change(r=>r.set('README.md',Buffer.from('edited'))),'README.md.size'],
    [await change(r=>r.set('extra',Buffer.from('1'))),'ZIP'],
    [await change((r,m)=>r.get(m.files[0].path)[3]^=1),/07-media.*sha256/],
    [await change((r,m)=>{
      const key='05-canvas/001/edges.json',edges=JSON.parse(r.get(key));
      edges[0].to_id='foreign';
      const bytes=Buffer.from(JSON.stringify(edges));
      r.set(key,bytes);m.documentHashes[key]={size:bytes.length,sha256:hash(bytes)};
      r.set('manifest.json',Buffer.from(JSON.stringify(m)));r.set('manifest.sha256',Buffer.from(hash(r.get('manifest.json'))));
    }),/edges.json.to_id/],
  ]){
    const res=await post(file);
    assert.equal(res.ok,false,JSON.stringify(res));
    assert.match(res.issue.path,new RegExp(expected));
    assert.deepEqual(counts(),before);
  }
  const preview=await post(await exportTrain());
  assert.equal(preview.ok,true,JSON.stringify(preview));
  const path=endpoint+'/'+preview.token;
  assert.deepEqual(counts(),before);
  await fetch(path,{method:'DELETE'});
  assert.deepEqual(readdirSync(FILES_DIR).sort(),disk);
  const retry=await post(await exportTrain());
  db.exec("CREATE TEMP TRIGGER fail_import BEFORE INSERT ON projects BEGIN SELECT RAISE(ABORT,'rollback test'); END");
  try { assert.equal((await fetch(endpoint+'/'+retry.token,{method:'POST'})).status,500); }
  finally { db.exec('DROP TRIGGER fail_import'); }
  assert.deepEqual(readdirSync(FILES_DIR).sort(),disk);
  assert.equal((await fetch(path,{method:'POST'})).status,409);
  assert.deepEqual(counts(),before);
});

for(const width of [1440,375,320])test('F18 导入交接包、下载报告、同名隔离及往返 '+width,async t=>{
  const browser=await (width===375?webkit:chromium).launch();
  t.after(()=>browser.close());
  const p=await browser.newPage({viewport:{width,height:width===1440?900:812},locale:'zh-CN',hasTouch:width<768,isMobile:width<768});
  p.setDefaultTimeout(5000);
  await p.goto(root+'/#/projects',{waitUntil:'networkidle'});
  const btn=name=>p.getByRole('button',{name,exact:true});
  await btn('新项目').click();
  const pick=async buffer=>{
    const choose=p.waitForEvent('filechooser');
    await btn(await btn('重新选择').count()?'重新选择':'导入项目交接包').click();
    await (await choose).setFiles({name:'晚班列车.zip',mimeType:'application/zip',buffer});
  };
  const capture=async name=>{
    assert.ok(await p.locator('.sheet').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    if(process.env.IMPORT_REFERENCE&&width!==320)await p.screenshot({path:'../screenshots/'+(width===375?'mobile':'desktop')+'/'+name+'.png',animations:'disabled'});
  };
  await pick(await old());
  await p.getByText('格式校验不合格，详情请见报告。').waitFor();
  await capture('project-import-error');
  const downloading=p.waitForEvent('download');
  await p.getByText('下载报告').click();
  const report=readFileSync(await (await downloading).path(),'utf8');
  assert.match(report,/manifest.json.version[\s\S]+预期 · 2[\s\S]+实际 · 1[\s\S]+重新导出[\s\S]+详情请看标准版导出包的数据。\nhttps:\/\/github.com\/Chora666\/musepot\/blob\/main\/docs\/project-package.md\s*$/);
  const before=list('projects').length;
  await pick(await exportTrain());
  await btn('导入为新项目').waitFor();
  assert.equal(list('projects').length,before);
  await capture('project-import');
  const response=p.waitForResponse(r=>r.url().startsWith(endpoint+'/')&&r.request().method()==='POST');
  await btn('导入为新项目').click();
  const res=await response;
  const {id}=await res.json();
  assert.ok(id&&id!=='train');
  await p.waitForURL('**/projects/'+id);
  assert.equal((await fetch(res.url(),{method:'POST'})).status,409);
  assert.equal(list('projects').length,before+1);
  const [project]=list('projects',{id}),[board]=list('canvases',{project_id:id});
  assert.match(project.title,/晚班列车 \(\d+\)/);
  assert.equal(project.resume.canvas,board.id);
  assert.notEqual(board.id,canvas.id);
  const [edge]=list('canvas_edges',{canvas_id:board.id});
  const nodes=list('canvas_nodes',{canvas_id:board.id});
  assert.equal(nodes.find(n=>n.id===edge.from_id).title,a.title);
  assert.equal(nodes.find(n=>n.id===edge.to_id).title,b.title);
  assert.equal(nodes.find(n=>n.type==='edit').data.editHistory[0].sources[0].node,edge.to_id);
  const shot=list('shots',{project_id:id}).find(s=>s.chosen);
  assert.equal(list('takes',{id:shot.chosen})[0].shot_id,shot.id);
  assert.notEqual(project.cover,list('projects',{id:'train'})[0].cover);
  const copy=await extract(await (await fetch(root+'/api/projects/'+id+'/export.zip')).blob());
  assert.equal(copy.manifest.files.length,9);
  assert.deepEqual(copy.manifest.missing,[]);
  const again=await post(await (await fetch(root+'/api/projects/'+id+'/export.zip')).blob());
  assert.equal(again.ok,true);
  await fetch(endpoint+'/'+again.token,{method:'DELETE'});
});

test('F18 系列设定、源稿与分组归属新项目，任务仅留历史',async()=>{
  const series=insert('series',{title:'晚班系列'});
  const p=insert('projects',{series_id:series.id,title:'支线'});
  const photo=list('projects',{id:'train'})[0].cover;
  insert('bible_entries',{owner_type:'series',owner_id:series.id,section:'scene',images:[photo]});
  const board=insert('canvases',{project_id:p.id});
  const shot=insert('shots',{project_id:p.id,visual:p.id});
  const node=insert('canvas_nodes',{canvas_id:board.id,type:'video',x:10,y:22,origin_key:'shot:'+shot.id});
  const task=insert('gen_tasks',{canvas_id:board.id,node_id:node.id,status:'running',input:{prompt:'等车'}});
  update('canvas_nodes',node.id,{data:{taskId:task.id,status:'running',prompt:shot.id}});
  update('shots',shot.id,{canvas_group:{canvas_id:board.id,node_ids:[node.id],output:node.id}});
  const preview=await post(await (await fetch(root+'/api/projects/'+p.id+'/export.zip')).blob());
  assert.equal(preview.ok,true,JSON.stringify(preview));
  const {id}=await (await fetch(endpoint+'/'+preview.token,{method:'POST'})).json();
  const [project]=list('projects',{id});
  assert.notEqual(project.series_id,series.id);
  const [entry]=list('bible_entries',{owner_id:project.series_id});
  assert.notEqual(entry.images[0],photo);
  const [newShot]=list('shots',{project_id:id});
  const [card]=list('canvas_nodes',{canvas_id:newShot.canvas_group.canvas_id});
  assert.equal(card.origin_key,'shot:'+newShot.id);
  assert.equal(card.data.prompt,shot.id);
  assert.equal(newShot.visual,p.id);
  assert.equal(newShot.canvas_group.output,card.id);
  assert.equal(card.data.status,'failed');
  assert.equal(list('gen_tasks',{id:card.data.taskId})[0].status,'failed');
  assert.equal(list('gen_tasks',{id:task.id})[0].status,'running');
});
