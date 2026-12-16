export const editTemplates = ['still','narrative','trailer','rhythmic','montage','condensed'] as const;
export type EditTemplate = typeof editTemplates[number];
export const editLabels: Record<EditTemplate,string> = {
  still:'静态粗剪', narrative:'叙事剪辑', trailer:'预告片剪辑',
  rhythmic:'节奏混剪', montage:'氛围蒙太奇', condensed:'精简剪辑',
};
export function isEditTemplate(value:unknown):value is EditTemplate {
  return editTemplates.some(key=>key===value);
}

export type EditProposal = { template?:EditTemplate; prompt:string; seconds:number|null; refs:number[] };
export type EditRequest = {
  template?:EditTemplate;
  id:string; canvas:string; target:string; notes:{node:string;text:string}[]; prompt:string; seconds:number|null; optimize:boolean;
  sources:{node:string;file:string}[]; previous?:string;
};
export type EditSource = { media?:'image'|'video'; node:string; file:string; sha256:string; title:string };
export const editStages = ['处理中…','读取素材','分析画面','剪辑中','审片中','优化中','待核对'] as const;
export type EditStage = typeof editStages[number];
export type EditRecord = Omit<EditRequest,'sources'> & {
  sources:EditSource[]; rulesVersion:string; rulesHash:string;
  state:'running'|'failed'|'sample'|'done'; stage:EditStage;
  file?:string; output?:string; review?:EditReview;
};
export type EditReview = {
  sha256:string;
  cuts:{ node:string; start:number; end:number; overlap:number; reason:string }[];
  revisions:{ sha256:string; issues:string[]; action:string; watched:boolean; listened:boolean }[];
};
