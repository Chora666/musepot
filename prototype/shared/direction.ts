import { detectGenre, genres, type Pair } from './genres.ts';

function style(id:string, name:Pair, match:RegExp, staging:Pair, camera:Pair, sound:Pair) {
  return {id,name,match,staging,camera,sound};
}

export const styles = [
  style('handheld',['手持纪实','Handheld realism'],/手持纪实|手持跟拍|handheld realism/i,
    ['先有现场动作，再让观察者跟上。','Let events start before the observer reacts.'],
    ['肩高轻晃，略迟于人物转身','Shoulder height, slight drift trailing the turn'],
    ['保留衣料摩擦与现场底噪','Keep fabric rustle and location noise']),
  style('still',['克制定机','Locked observation'],/固定机位|克制定机|locked observation/i,
    ['让人物走入又离开，空场多留一拍。','Let the subject enter and exit, leaving one empty beat.'],
    ['固定中远景，纵深内调度','Lock a medium wide view and stage in depth'],
    ['让画外环境声延续到空场','Carry offscreen ambience into the empty frame']),
  style('suspense',['悬念留白','Withheld reveal'],/悬念留白|withheld reveal/i,
    ['先给反应，稍后才揭示原因。','Show the reaction before revealing its cause.'],
    ['前景遮住一角，缓慢移焦至线索','Mask one corner, slowly rack focus to the clue'],
    ['声源先于画面出现，揭晓时停顿','Let sound lead the reveal, then pause']),
  style('longtake',['长镜调度','Continuous take'],/长镜头|长镜调度|一镜到底|continuous take|one.take/i,
    ['用人物交接视线或物品传递叙事焦点。','Pass attention between actors through glances or objects.'],
    ['连续横移跟随，借走位改变景别','Track laterally without cutting, reframe through blocking'],
    ['随人物距离连续改变声场','Shift perspective continuously with distance']),
  style('symmetry',['对称冷幽默','Symmetric deadpan'],/对称冷幽默|symmetric deadpan/i,
    ['让越界动作打破秩序，旁人保持平静。','Break an orderly routine while witnesses stay composed.'],
    ['正面居中，保留两侧对称空间','Frame frontally with equal space on both sides'],
    ['重复节拍突然少一拍','Drop one beat from a repeating sound']),
  style('montage',['诗意蒙太奇','Poetic montage'],/诗意蒙太奇|poetic montage/i,
    ['用相似动作呼应两处不同时间或空间。','Echo a gesture across different times or spaces.'],
    ['以形状相似的局部衔接视线','Connect matching details through the eye line'],
    ['让前一段声音提前搭到下一处','Bridge the transition with the previous sound']),
  style('cut',['节奏快切','Rhythmic cuts'],/节奏快切|快切|rhythmic cuts/i,
    ['把动作分解为起势、受阻、完成三个节拍。','Break action into onset, resistance and release.'],
    ['短促推近，动作落点对齐节拍','Push in sharply and land movement on the beat'],
    ['用短促实音标记每个动作落点','Mark each landing with a short practical sound']),
  style('pursuit',['主观跟随','Subjective tracking'],/主观跟随|subjective tracking/i,
    ['信息只在人物亲眼看到时出现。','Reveal information only when the character sees it.'],
    ['贴近肩后随视线转向','Track close behind the shoulder and turn with the gaze'],
    ['呼吸居前，远声随转身偏移','Bring breath forward and pan distant sound with the turn']),
  style('epic',['空间史诗','Epic scale'],/空间史诗|epic scale/i,
    ['用微小的行动标出人物与环境的尺度差。','Use a small action to measure the scale of the environment.'],
    ['低位广角缓升，人物留在下沿','Rise slowly from a low wide view, subject at the lower edge'],
    ['近处单响过渡到宽阔远场','Expand an isolated near sound into a distant soundscape']),
  style('two',['双人关系','Intimate two-shot'],/双人关系|intimate two.shot/i,
    ['用距离的变化代替人物直接解释关系。','Change physical distance instead of explaining a relationship.'],
    ['同框双人，沿两人中线轻推','Keep both in frame and push along the midline'],
    ['在对话间保留换气声','Keep breaths between lines']),
  style('shadow',['明暗遮挡','Chiaroscuro'],/明暗遮挡|chiaroscuro/i,
    ['让人物在说出关键信息前跨过明暗边界。','Cross a light boundary before the crucial line.'],
    ['侧逆光下小幅横移，让暗部逐渐打开','Slide sideways in rim light to reveal the shadows'],
    ['从暗部传来一次清晰的近响','Place one distinct close sound in the darkness']),
  style('ensemble',['群像调度','Ensemble blocking'],/群像调度|ensemble blocking/i,
    ['用接力动作让每个角色改变下一人的选择。','Relay actions so each character alters the next choice.'],
    ['分层构图，焦点在前后排间交接','Layer the frame and pass focus between foreground and background'],
    ['用方向不同的人声引导注意力','Guide attention with voices from different directions']),
  style('mock',['访谈反差','Interview contrast'],/访谈反差|反差访谈|interview contrast/i,
    ['让对镜头的陈述与身后的动作产生反差。','Contrast a direct address with action in the background.'],
    ['采访构图，迟疑后轻摇向背景','Hold an interview frame, then pan hesitantly to the background'],
    ['保留尴尬静默与现场插话','Keep awkward pauses and interruptions']),
];

export type Direction = { genre?:string; style?:string };

export function validDirection(value:unknown):value is Direction {
  if(!value || typeof value!=='object' || Array.isArray(value))return false;
  return Object.entries(value).every(([key,id])=>key==='genre'?genres.some(g=>g.id===id):
    key==='style'&&styles.some(s=>s.id===id));
}

type Guidance = Direction & {
  subject?:string; method?:string; story?:string; visual?:string; staging?:string; camera?:string; sound?:string;
};

export function resolveDirection(prefs:Direction|null|undefined,text:string,lang:string,action:string,template?:string):Guidance|undefined{
  const i=lang==='en'?1:0;
  const genre=prefs?.genre?genres.find(g=>g.id===prefs.genre):detectGenre(text) ??
    genres.find(g=>g.id===({'CT-002':'mystery','CT-004':'comedy','CT-012':'documentary'} as Record<string,string>)[template??'']);
  const style=prefs?.style?styles.find(s=>s.id===prefs.style):styles.find(s=>s.match.test(text)) ??
    styles.find(s=>s.id===(template==='CT-006'?'longtake':genre?.style));
  if(!genre&&!style)return;
  const shot=['shots','shot_prompt','video','image','cards','edit'].includes(action);
  return {
    ...(genre && {genre:genre.id,subject:genre.name[i],...(shot?{visual:genre.visual[i]}:{story:genre.story[i]})}),
    ...(style && {style:style.id,method:style.name[i],...(shot?
      {camera:style.camera[i],sound:style.sound[i]}:{staging:style.staging[i]})}),
  };
}
