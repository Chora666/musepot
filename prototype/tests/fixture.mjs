// Loaded explicitly by the isolated browser tests, never imported by the application.
import { genres } from '../shared/genres.ts';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readFile, unlink } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { FILES_DIR, get, insert, list, tx, update } from '../server/db.ts';
import { saveFile } from '../server/files.ts';
import { shotSpec } from '../shared/studio.ts';
import { canvasFor, placer, sendShots } from '../server/gen.ts';
// 只在隔离测试中构造旧版手动上画布的历史节点。
export function legacyShot(id,canvas_id){
  const shot=get('shots',id),board=canvas_id?get('canvases',canvas_id):canvasFor(shot.project_id);
  const {x,y}=placer(board);
  return {canvas_id:board.id,node_ids:sendShots(board,[shot],x,y)};
}
import { installHost } from '../server/production.ts';
// 只在临时目录运行：测试用临时端口，参考原型（npm run demo）自建临时数据目录。
if(process.env.API_PORT!=='0'&&process.env.MUSEPOT_DEMO!=='1')throw Error('Temporary server required');
const examples = [
  ['小雨穿着黄色雨衣，独自站在雨后的站台上。', '远景','缓慢推近','屋檐滴水', 3],
  ['小雨摊开手里的车票。','特写','固定','纸张摩擦', 2],
  ['手机响起，小雨把电话贴到耳边。','近景','轻微跟随','电话铃声', 3],
  ['小雨抬头望向对面站台。','特写','缓慢推近','远处的汽笛', 2],
  ['一个男人举着电话，站在对面的灯下。','全景','固定','站台广播', 4],
  ['列车驶过，灯光短暂淹没两个人的视线。','远景','横移','列车驶过', 3],
];

function seed() {
  for (const t of list('takes',{status:'running'})) update('takes', t.id, {status:'failed'});
  if (get('projects','train')) return;
  tx(() => {
    const p = insert('projects', {id:'train', title:'晚班列车', type:'独立短片', stage:'初稿',
      overview:{logline:'错过末班车的女孩，在对面站台看见了电话里的那个人。',visual:'冷蓝夜色，暖黄站灯', mood:'安静、克制'},
      story:'雨停了。小雨摊开车票，电话却在此时响起。\n\n“你还会回来吗？”\n\n她抬起头，对面的人举着电话。列车呼啸而过。'});
    const project_id = p.id;
    const scene = insert('outline_nodes',{id:'platform',project_id,sort:1,title:'站台',location:'雨后的郊区火车站',characters:'小雨',event:'小雨接到电话，抬头望向对面。',duration:17});
    insert('outline_nodes',{id:'morning',project_id,sort:2,title:'清晨',location:'候车室',characters:'小雨',event:'天亮了。'});
    insert('bible_entries',{owner_id:project_id,owner_type:'project',section:'character',title:'小雨',body:'黑色齐耳短发，穿黄色雨衣。'});
    for (const [i,text] of ['外景 郊区火车站 夜','小雨摊开车票，电话响起。','电话里的声音','你还会回来吗？'].entries())
      insert('script_elements',{project_id,kind:['scene','action','character','dialogue'][i],text,sort:i+1,outline_id:i ? null : scene.id});
    const rows = examples.map(([visual,shot_size,camera_move,sound,duration],i) =>
      insert('shots',{id:'shot'+i,project_id,outline_id:scene.id,visual,shot_size,camera_move,sound,duration,sort:i+1,dialogue:i===2?'你还会回来吗？':''}));
    for (const [i,s] of rows.entries()) {
      const spec = {...shotSpec(s,rows,list('takes'),scene,p),video:false,seconds:undefined};
      const file = saveFile(readFileSync('tests/media/'+spec.frame+'.jpg'),s.id+'.jpg','image/jpeg');
      const t = insert('takes',{shot_id:s.id,file:file.id,poster:file.id,status:'done',spec});
      if (i < 3) { s.chosen=t.id; update('shots',s.id,{chosen:t.id}); }
    }
  });
}

const sizes = {'16:9':[832,468],'9:16':[468,832]};
// 长视频离线桩：按规则包冻结的整帧数出一段片子，附与 tools/video-workbench.mjs 两种检查相符的时间线和审片记录。
// 阶段只按这里实际走到的回报，不预测。
// 一镜到底的无声样片：三段同源接续，接点、原素材与全片都按 1× 实看记录（字段对应 takeEvidenceComplete）
function longTakeReview({sha256,fps,targetFrames,autoOptimize}){
  const revision=1,base=Math.floor(targetFrames/3);
  const lens=[base,base,targetFrames-2*base];
  const ranges=lens.map(l=>[0,l]);
  const sources=lens.map((l,i)=>({sha256:String.fromCharCode(98+i).repeat(64),fps,frames:Math.max(l,4*fps)}));
  const play=(f,start,end)=>({sha256:f.sha256,fps:f.fps,start,end,speed:1,continuous:true,viewer:'播放器实看记录',observed:'运动连贯',evidence:'记录/'+start});
  const file={sha256,fps,frames:targetFrames};
  let at=0;
  const cuts=lens.slice(0,-1).map((l,i)=>{at+=l;return {frame:at,before:ranges[i][1]-1,after:ranges[i+1][0],revision,sha256,evidence:'接点记录',status:'通过',played:true,
    finalPlayback:play(file,Math.max(0,at-24),Math.min(targetFrames,at+96)),decision:'动作连续，保留',
    zones:['脸','道具','地面'].map(id=>({id,motion:'沿原轨迹',luma:'平稳',chroma:'无突变',texture:'一致',neighbors:'两侧无尖峰',status:'通过'}))};});
  const seams=cuts.map(({frame})=>({frame,zones:['脸','道具','地面'],originalSha256:null}));
  const timeline={targetFrames,fps,ranges,revision,sha256,audio:false,soundRequired:false,autoOptimize,sources,seams,details:[],
    post:{masterSha256:sha256,exports:[],required:false,unresolved:[]}};
  const report={revision,sha256,status:'通过',silenceReason:'离线样片无声',fullPlayback:play(file,0,targetFrames),details:[],noDetails:'逐段无远景或遮挡',
    rounds:[],sourcePlaybacks:sources.map(s=>play(s,0,Math.min(96,s.frames))),cuts};
  return {timeline,report};
}
export const filmTiming={step:1200};
async function film(t,d,progress){
  const {targetFrames,fps}=d.snapshot;
  const base=join(FILES_DIR,t.id);
  const run=promisify(execFile);
  try {
    progress('生成中');await wait(filmTiming.step);
    const [w,h]=sizes[t.spec.aspect];
    await run('ffmpeg',['-v','error','-y','-i','tests/media/'+t.spec.frame+'.jpg','-vf','scale='+w+':'+h+':force_original_aspect_ratio=increase,crop='+w+':'+h+',setsar=1','-frames:v','1','-q:v','2',base+'.jpg']);
    progress('剪辑中');await wait(filmTiming.step);
    await run('ffmpeg',['-v','error','-y','-loop','1','-framerate',String(fps),'-i',base+'.jpg','-frames:v',String(targetFrames),
      '-vf','noise=alls=4:allf=t','-pix_fmt','yuv420p','-c:v','libx264','-preset','veryfast','-r',String(fps),'-movflags','+faststart',base+'.mp4']);
    progress('审片中');await wait(filmTiming.step);
    const jpg=readFileSync(base+'.jpg'),clip=readFileSync(base+'.mp4');
    const sha256=createHash('sha256').update(clip).digest('hex');
    if(d.snapshot.mode==='long-take')return {jpg,clip,review:longTakeReview({sha256,fps,targetFrames,autoOptimize:d.snapshot.autoOptimize})};
    const stamp={sha256,revision:1,status:'通过',played:true,evidence:'frames'};
    const cut=Math.floor(targetFrames/3);
    const shots=[0,1,2].map(i=>({source:'source'+(i+1),range:[0,i<2?cut:targetFrames-2*cut],appearances:[]}));
    const timeline={...stamp,fps,targetFrames,autoOptimize:d.snapshot.autoOptimize,shots,events:d.snapshot.requiredEvents,tracks:[]};
    const report={reviews:shots.map(shot=>({...shot,...stamp})),
      cuts:[cut,2*cut].map(frame=>({...stamp,frame,before:cut-1,after:0,actionVerified:true})),
      motion:{...stamp,events:[],tracks:[],noEvents:'空景',noObjects:'空景'}};
    return {jpg,clip,review:{timeline,report}};
  } finally { for(const ext of ['.jpg','.mp4']) unlink(base+ext,()=>{}); }
}
async function produce({task:t,directive:d},progress) {
  if(d)return film(t,d,progress);
  await new Promise(resolve=>setTimeout(resolve,1300));
  const {video,seconds,frame,aspect} = t.spec;
  const [w,h] = sizes[aspect];
  const base = join(FILES_DIR,t.id);
  const versions = list('takes',t.node_id?{node_id:t.node_id}:{shot_id:t.shot_id});
  const style = (versions.length-1)%3;
  const grade = ['',',eq=contrast=1.09:saturation=0.78:brightness=0.035',',eq=saturation=1.3:gamma=1.1'][style];
  const filter = 'scale='+ (w+style*64)+':'+(h+style*36)+':force_original_aspect_ratio=increase,crop='+w+':'+h+',setsar=1'+grade;
  const run = promisify(execFile);
  const load = promisify(readFile);
  try {
    await run('ffmpeg',['-v','error','-y','-i','tests/media/'+frame+'.jpg','-vf',filter,'-frames:v','1','-q:v','2',base+'.jpg']);
    if (video) {
      const duration = Math.max(0.1,seconds ?? 3);
      await run('ffmpeg',['-v','error','-y','-loop','1','-framerate','24','-i',base+'.jpg','-t',String(duration),
        '-vf','noise=alls=4:allf=t,fade=in:d=0.12,fade=out:st='+Math.max(0,duration-.18)+':d=0.18',
        '-pix_fmt','yuv420p','-c:v','libx264','-preset','veryfast','-movflags','+faststart',base+'.mp4']);
    }
    const jpg = await load(base+'.jpg');
    const clip = video ? await load(base+'.mp4') : undefined;
    return {jpg,clip};
  } finally {
    for(const ext of ['.jpg','.mp4']) unlink(base+ext,()=>{});
  }
}

// 侧栏对话离线桩：按阶段回报，几秒后给出文字和候选，不调用模型、不派发生成。
// 文字里带「模拟失败」时先回报失败，原任务随后完成，用来演示「核对」只查原任务。
export const chatTiming={step:900};
const chatTasks=new Map();
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function chatReply({text,refs},mode){
  const name=refs.find(r=>r.kind==='node')?.title??refs[0]?.title;
  const of=name?'「'+name+'」':'这一段';
  // 第 2 期：要成片时给一条生成提议，只是提议，工作台确认后才派发
  if(/生成|拍成|成片|长视频/.test(text)){
    const asked=Number(/(\d+(?:\.\d+)?)\s*秒/.exec(text)?.[1]);
    const seconds=asked>0?asked:/自动/.test(text)?null:mode==='chat'?8:20;
    return{text:seconds!==null?'按'+of+'拍一段 '+seconds+' 秒。':'先确认当前镜头的时长。',candidates:[],proposal:{
      prompt:'雨后的站台，黄雨衣的人背对镜头；车灯从画外扫过，雾气亮起，人物回头。',seconds,aspect:'16:9',
      refs:refs.flatMap((r,i)=>r.file?[i]:[])}};
  }
  if(/分镜|拆/.test(text))return{text:'按'+of+'拆成三镜，节奏从静到动。',candidates:[
    {label:'远景',text:'镜 1 · 远景，6 秒。积水站台全貌，雨衣背影很小，只有远处一点车灯。'},
    {label:'中景',text:'镜 2 · 中景，5 秒。车灯扫过，雾气亮起，背影第一次被看清。'},
    {label:'特写',text:'镜 3 · 特写，4 秒。半侧脸，睫毛上的水珠反光，呼出一口白气。'}]};
  if(/声音|音效/.test(text))return{text:'声音按远近分三层，都写成文字，可以放进提示词第 6 段。',candidates:[
    {label:'三层声音',text:'底层：雨后滴水和远处城市低频，一直在。中层：列车制动声由远及近。前景：雨衣摩擦声、一口呼气。车灯扫过时其余声音压低 2 秒，只留滴水。'}]};
  if(/六段|提示词/.test(text))return{text:'按六段写好了，保留'+of+'的车灯和雾。',candidates:[
    {label:'六段式',text:'画幅：16:9，8 秒。人物：黄雨衣的人背对镜头。场景与光：雨后积水站台，尽头一盏灯，车灯扫过。节拍：0-3s 静止，3-6s 车灯扫入，6-8s 回头。运镜：低机位缓推。声音与禁令：只留滴水和制动声，不出现字幕。'}]};
  if(/一致/.test(text))return{text:of+'和上一镜的雨衣颜色、站台方向一致；积水反光方向不一致，建议统一成从右往左。',candidates:[]};
  return{text:'三版都留着'+of+'的气氛，差在机位和光。',candidates:[
    {label:'缓推',text:'16:9，8 秒。从站台尽头缓慢推近，雨衣背影由小变大；车灯在第 5 秒扫过，雾气被照亮的一瞬人物回头。'},
    {label:'一盏灯',text:'16:9，8 秒。整个站台只有尽头一盏灯亮着；车灯从画外扫入时才看清积水和雨衣，扫过后重新只剩那一盏灯。'},
    {label:'倒影',text:'16:9，8 秒。只拍积水里的倒影，车灯划过时倒影里的人抬头。'}]};
}
async function chat(input,progress){
  const {taskId}=input.control;
  const task={status:'running',stage:'已收到'};
  chatTasks.set(taskId,task);
  const step=s=>{task.stage=s;progress(s);};
  await wait(chatTiming.step);
  if(input.data.refs.some(r=>r.file||r.frames?.length)){step('看参考');await wait(chatTiming.step);}
  step('写回复');
  const reply=chatReply(input.data,input.control.mode);
  const direction=input.agent?.filmDirection;
  if(direction&&reply.candidates.length){
    const i=input.data.context.lang==='en'?1:0;
    const beat=genres.find(g=>g.id===direction.genre)?.beat[i];
    const sample=[beat,direction.camera,direction.sound].filter(Boolean).join(' · ');
    if(sample)reply.candidates[0]={label:direction.method||direction.subject,text:sample};
  }
  if(/模拟失败/.test(input.data.text)){
    setTimeout(()=>{task.status='done';task.reply=reply;},chatTiming.step);
    throw Error('offline');
  }
  await wait(chatTiming.step);
  Object.assign(task,{status:'done',reply});
  return reply;
}
async function chatStatus(taskId){
  const t=chatTasks.get(taskId);
  if(!t)return null;
  return t.status==='done'?{status:'done',reply:t.reply}:{status:'running',stage:t.stage};
}

seed();
// 长视频按 Muse §3 的上限给 6 次视频调用；普通生成仍是 1 次。
export const fixture={features:{continuation:true},quote:kind=>({images:kind==='image'?1:0,videos:kind==='image'?0:1,retakes:0,maxClipSeconds:kind==='image'?10:30,fee:null}),accept:({plan,spec})=>({authorizationId:'test',limits:plan?{images:0,videos:6,retakes:2,maxClipSeconds:10}:{images:spec.video?0:1,videos:spec.video?1:0,retakes:0,maxClipSeconds:spec.video?30:10}}),produce,
  writeImages:true,
  write:async(action,text,context,signal,lang)=>{
    // 仅演示候选和采纳。模板决定段数，不把规则、示例或素材备注写回用户稿件。
    const en=lang==='en';
    let direction;
    try{direction=JSON.parse(context.split('\n\n').at(-1)).filmDirection;}catch{ /* plain background */ }
    const beat=genres.find(g=>g.id===direction?.genre)?.beat[en?1:0];
    const camera=direction?.camera, sound=direction?.sound;
    const candidate={label:en?'Demo draft':'演示草稿',text,outline:null,script:null,shots:null};
    const parts=text.split(/\n+/).filter(s=>s.trim());
    if(action==='shots'||action==='script'||action==='outline'){
      let guide;
      try { guide=JSON.parse(context.split('\n')[0]); } catch { /* free-form context */ }
      const n=guide?.stage===action&&guide.goals?.length || Math.max(1,parts.length);
      const lines=Array.from({length:n},(_,i)=>parts.slice(Math.ceil(i*parts.length/n),Math.ceil((i+1)*parts.length/n)).join('\n'));
      candidate.text=en?'Scene draft':'场景草稿';
      if(action==='script')candidate.script=lines.filter(Boolean).map(line=>({kind:'action',text:line}));
      if(action==='script'&&beat&&!text.includes(beat))candidate.script.push({kind:'action',text:beat});
      if(action==='outline')candidate.outline=lines.map((event,i)=>({title:(en?'Scene ':'场次 ')+(i+1),event,duration:3}));
      if(action==='shots')candidate.shots=lines.map((line,i)=>{
        const visual=line||parts.at(-1)||text;
        const shot_size=i?(en?'Close-up':'近景'):(en?'Wide shot':'远景');
        return {visual,shot_size,camera_move:camera||'',sound:sound||'',music:'',dialogue:'',duration:3,
          ai_prompt:[shot_size,visual,camera,sound].filter(Boolean).join(' · ')};
      });
    }else if(action==='shot_prompt'){
      candidate.text=(en?[
        'Format · 16:9, 6 seconds','Subject · '+text,'Light · Soft natural light',
        'Timing · Establish for 2s, hold the action for 4s','Camera · '+(camera||'Wide shot, slow push in'),'Audio · '+(sound||'Ambient sound, no music')
      ]:[
        '画幅 · 16:9，6 秒','主体 · '+text,'光影 · 柔和自然光',
        '节拍 · 前 2 秒交代环境，后 4 秒呈现动作','运镜 · '+(camera||'远景缓慢推近'),'声音 · '+(sound||'保留环境声，无配乐')
      ]).join('\n');
    }else{
      const endings={
        write:['远处传来一阵脚步声。','Footsteps approach.'],
        story:['多年以后，一封信道出了那晚的秘密。','Years later, a letter reveals what happened that night.'],
        diverge:['如果换一个人来讲呢？','What if someone else told the story?'],
        five:['重逢、告别、错认、秘密、和解。','Reunion, farewell, mistaken identity, secrecy, reconciliation.'],
        twist:['原来这一幕早已发生过。','It had all happened before.'],
        combine:['两条时间线在这一刻相遇。','Two timelines converge.'],
        dialogue:['“你还记得吗？”','“Do you remember?”'],
        absurd:['连影子也开始排队。','Even the shadows line up.'],
        emotion:['她悄悄松开攥紧的手。','She slowly unclenches her fist.'],
        sound:['脚步声渐近，忽然停下。','Footsteps approach, then stop.'],
        consistency:['核对前后镜头的时间和道具。','Check time and props across shots.'],
      };
      candidate.text=action==='polish'?text.trim().replace(/[ \t]+/g,' ').replace(/([。！？!?.])\1+/g,'$1')
        :[text,beat&&['write','story'].includes(action)?beat:endings[action]?.[en?1:0]].filter(Boolean).join('\n');
    }
    return {candidates:[candidate]};
  },chat,chatStatus};
installHost(fixture);

// 参考截图、参考原型和使用剧本共用的灵感与画布样本，服务启动后调用。
export async function seedReference(root){
  const create=async(table,body)=>{
    const r=await fetch(root+'/api/t/'+table,{method:'POST',body:JSON.stringify(body)});
    if(!r.ok)throw Error(await r.text());
    return r.json();
  };
  // 共享分镜原图，镜号与原始 JPG 序号并不相同。
  const still=n=>list('takes',{shot_id:'shot'+(n-1)})[0].file;
  update('projects','train',{cover:still(1)});
  const asset=(kind,title,body,tags,...shots)=>create('assets',{kind,title,body,tags,files:shots.map(still)});
  await asset('character','对面的人','深色长外套，站在对面站台的灯下。列车经过前，他始终没有挪动。',['晚班列车','对面站台'],5);
  await asset('character','小雨','黑色齐耳短发，穿黄色雨衣。电话响起，她抬头望向铁轨另一侧。',['晚班列车','黄雨衣','接电话'],4,3);
  await asset('world','没有日期的车票','只有错过末班车的人，才能凭它回到那一晚，在对面站台看见电话里的人。',['晚班列车','时间']);
  await asset('scene','郊区站台','雨刚停。暖黄灯光落在湿地上，两座站台之间隔着两条铁轨。',['晚班列车','夜外'],1,5);
  await asset('sound','列车进站','先听见远处的汽笛，再让车轮声盖过电话里的呼吸。列车驶离后只留滴水声。',['晚班列车','环境声']);
  await asset('prop','旧车票','纸面被雨水浸软，边缘起皱。小雨用双手摊开它，寻找乘车日期。',['晚班列车','纸张'],2);
  await asset('reference','雨夜光色','冷蓝夜色里保留站灯的暖黄。列车驶过时让灯光短暂掠过画面。',['晚班列车','色彩','运动'],6,1);
  const idea=await create('ideas',{text:'一张没有日期的车票，能让人回到错过末班车的那一晚。',category:'故事'});
  const canvas=await create('canvases',{title:'夜班 · 光线',project_id:'train'});
  const card=(title,x,type,data)=>create('canvas_nodes',{canvas_id:canvas.id,title,x,y:0,w:300,h:230,type,data});
  const a=await card('雨夜站台',0,'text',{text:'雨停了。远处的车灯穿过雾气。'});
  const b=await card('站台远景',480,'video',{mode:'t2v',prompt:'雨后，站台上亮起一盏灯。',params:{duration:3}});
  await create('canvas_edges',{canvas_id:canvas.id,from_id:a.id,to_id:b.id,kind:'ref',ord:0});
  return {idea,canvas,a,b};
}
