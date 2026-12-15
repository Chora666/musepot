export type EditProposal = { prompt:string; seconds:number|null; refs:number[] };
export type EditRequest = {
  id:string; canvas:string; target:string; notes:{node:string;text:string}[]; prompt:string; seconds:number|null; optimize:boolean;
  sources:{node:string;file:string}[]; previous?:string;
};
export type EditSource = { node:string; file:string; sha256:string; title:string };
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
