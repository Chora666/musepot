export type Options = {
  mode?: 'long-take' | 'director';
  enhanceConsistency: boolean;
  autoOptimize: boolean;
  allowGeneratedFrames: boolean;
  allowAmbientGain: boolean;
  events: string;
};

/** 长视频选项的唯一默认值：增强一致性开，其余关，拍摄方式不预选。分镜、画布与侧栏确认都从这里取 */
export const defaultOptions:Readonly<Options>={enhanceConsistency:true,autoOptimize:false,allowGeneratedFrames:false,allowAmbientGain:false,events:''};

export const maxSeconds=30;
export const clipSeconds=10;
/** Muse §3：每次请求最多 6 次成功的视频调用，失败不计数，也不自动重试 */
export const maxVideoCalls=6;

export type Features=Partial<Record<'image'|'video'|'long-take'|'director'|'autoDuration'|'taskLookup',boolean>>;
export function unavailable(features:Features|undefined, video:boolean, long:boolean, automatic:boolean, mode?:Options['mode']){
  if(features?.[video?'video':'image']===false)return true;
  return long&&((automatic&&features?.autoDuration===false)||(mode?features?.[mode]===false:
    features?.['long-take']===false&&features?.director===false));
}

export type UsageKind='image'|'video'|'long';
export type Quote={images:number;videos:number;retakes:number;maxClipSeconds:number;fee:string|null};
export function defaultQuote(kind:UsageKind):Quote {
  return {images:kind==='image'?1:0,videos:kind==='long'?maxVideoCalls:kind==='video'?1:0,
    retakes:kind==='long'?maxVideoCalls:0,maxClipSeconds:clipSeconds,fee:null};
}

// 只有自动时长由用户决定是否规划，固定时长直接决定路径。
export function longFor(seconds?:number|null, automatic=true) {
  return seconds==null ? automatic : seconds>clipSeconds && seconds<=maxSeconds;
}

export function clipError(seconds?:number) {
  return seconds!==undefined && (!Number.isFinite(seconds)||seconds<=0||seconds>clipSeconds)
    ? '普通视频时长须大于 0 且不超过 10 秒' : '';
}

export function durationError(seconds?:number) {
  if(!longFor(seconds,true))return '请选择自动，或填写超过 10 秒且不超过 30 秒的时长';
  return seconds!=null && !Number.isSafeInteger(seconds*24) ? '请按 24 fps 填写整帧时长，例如 10.5 秒' : '';
}
