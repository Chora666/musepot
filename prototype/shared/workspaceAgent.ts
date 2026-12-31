import { editTemplates } from './editing.ts';
import { z } from 'zod';
import { validDirection } from './direction.ts';

const id = z.string().regex(/^[\w-]{1,128}$/);
const title = z.string().trim().min(1).max(100);
const brief = z.string().trim().min(1).max(2000);
export const Page = z.enum(['home','projects','project','overview','board','story','script','outline','bible','shots','canvases','canvas','library','ideas']);
export const Location = z.strictObject({
  page: Page, lang:z.enum(['zh','en']), projectId:id.optional(), canvasId:id.optional(),
  rowId:id.optional(), sceneId:id.optional(), assetId:id.optional(),
  dialog:z.string().max(64).optional(),
  useDirection:z.strictObject({genre:id.optional(),style:id.optional()})
    .refine(d=>!!(d.genre||d.style)&&validDirection(d)).optional(),
  draft:z.strictObject({field:id, excerpt:z.string().max(500), truncated:z.boolean()}).optional(),
  buttons:z.array(z.strictObject({key:id, enabled:z.boolean(), reason:z.string().max(120)})).max(8),
});
export type LocationInfo = z.infer<typeof Location>;
export type Context = LocationInfo & {
  direction?:import('./direction').Direction;
  project?:string; canvas?:string; selected:string[]; at:number;
  row?:string; version:string;
  edges?:{from:string;to:string;order:number}[]; tasks:{id:string;stage:string}[];
};
export const Destination = z.strictObject({
  page:Page, nodeId:id.optional(), highlight:z.enum(['add','links','submit','longVideo','projectMenu','shotGenerate']).optional()
});
export type Target = z.infer<typeof Destination>;
export const Plan = z.discriminatedUnion('kind',[
  z.strictObject({kind:z.literal('rename'), title}),
  z.strictObject({kind:z.literal('shots'), visuals:z.array(brief).min(1).max(24)}),
  z.strictObject({kind:z.literal('cards'), cards:z.array(z.strictObject({
    type:z.enum(['text','image','video','edit']), title, text:brief,
    inputs:z.array(id).max(12)
  })).min(1).max(12)}),
  z.strictObject({kind:z.literal('connect'), from:id, to:id}),
  z.strictObject({kind:z.literal('disconnect'), edge:id}),
  z.strictObject({kind:z.literal('attach'), assetId:id, fileId:id, nodeId:id.optional(), title}),
  z.strictObject({kind:z.literal('roughCut'), title, prompt:z.string().trim().max(2000), template:z.enum(editTemplates).optional(),
    seconds:z.number().positive().refine(n=>Number.isSafeInteger(n*24)).nullable()}).refine(p=>!!p.template||!!p.prompt)
]);
export type AgentPlan = z.infer<typeof Plan>;
export type Preview = {plan:AgentPlan; labels:Record<string,string>; skipped?:number; order?:string[]; sourceVersion?:string; token:string;
  state:'pending'|'applied'|'undone'; result?:{canvasId?:string;nodeId?:string;count:number}};
