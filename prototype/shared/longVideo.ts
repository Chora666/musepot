export type Options = {
  mode?: 'long-take' | 'director';
  enhanceConsistency: boolean;
  autoOptimize: boolean;
  allowGeneratedFrames: boolean;
  allowAmbientGain: boolean;
  events: string;
};

export const maxSeconds=30;
export const clipSeconds=10;

export type Features=Partial<Record<'image'|'video'|'long-take'|'director'|'autoDuration'|'taskLookup'|'continuation'|'video2',boolean>>;

export type UsageKind='image'|'video'|'long';
export type Quote={images:number;videos:number;retakes:number;maxClipSeconds:number;fee:string|null};
export function defaultQuote(kind:UsageKind):Quote {
  return {images:kind==='image'?1:0,videos:kind==='image'?0:1,
    retakes:0,maxClipSeconds:kind==='image'?clipSeconds:maxSeconds,fee:null};
}

// 仅供旧项目的离线计划核对。新任务不再以 10 秒为分界。
export function longFor(seconds?:number|null, automatic=true) {
  return seconds==null ? automatic : seconds>clipSeconds && seconds<=maxSeconds;
}

export function clipError(seconds?:number) {
  return seconds!==undefined && (!Number.isFinite(seconds)||seconds<=0||seconds>maxSeconds)
    ? '视频时长须大于 0 且不超过 30 秒' : '';
}

export function durationError(seconds?:number) {
  if(!longFor(seconds,true))return '请选择自动，或填写超过 10 秒且不超过 30 秒的时长';
  return seconds!=null && !Number.isSafeInteger(seconds*24) ? '请按 24 fps 填写整帧时长，例如 10.5 秒' : '';
}

export function videoWarning(seconds:number|undefined,quote:Quote|undefined,features?:Features,previous=false){
  if(previous&&features?.continuation!==true)return '当前服务不支持续写';
  if((features?.video2||previous)&&(seconds==null||!Number.isInteger(seconds)||seconds<4||seconds>30))
    return '请填写 4–30 整秒';
  if(quote&&seconds!=null&&seconds>quote.maxClipSeconds)return '超过当前服务单次上限，请缩短或分镜制作';
  return '';
}
