export type Scope={user:string;target:string;version:string;build:string;job:string};
export type Entry={origin?:"owner";checkedAt?:number;startedAt?:number;confirmedAt?:number|null;seq:number;hash:string;report:{progress:unknown[]}};
export function ownerLedger(scope:Scope,checkedAt:number,startedAt:number,confirmedAt?:number|null):Promise<Entry & {
  origin:"owner";checkedAt:number;startedAt:number;confirmedAt:number|null;
}>;
type Render=(job:{requestId:string;project:string|null;prompt:string;ratio:string;seconds?:number;outputKey?:string;
  references:{file:string;use:string;media:string}[]})=>Promise<{blobKey:string;bytes:number;contentType:string;sha256?:string}>;
export type PrivateMedia={previous?:string[];image?:Render;referenceImage?:Render;video?:Render;url?:(key:string)=>string|Promise<string>;
  head?:(key:string)=>Promise<unknown>;
  delegate?:(message:string,key:string)=>Promise<{ok:boolean;taskId?:string}>;
  status?:(id:string)=>Promise<{taskId:string;status:string;returnContractStatus?:string;completedAction?:string}>;
};
export function readReference(body:string,build:string,args:{job:string;ticket:string;order:number;index?:number},
  expand:(part:Record<string,unknown>)=>Promise<void>):Promise<unknown>;
export function stageAgentFile(body:string,build:string,args:{job:string;ticket:string;base64:string;sourceSha?:string;index?:number;size?:number;sha?:string;failure?:string},partial?:boolean):
  Promise<{body:string;expires:number;failure:true}|{body:string;key:string;bytes:Uint8Array;mime:string;expires:number;retry?:string}>;
type Port={
  media?:PrivateMedia;
  chat?:(prompt:string,system:string,images?:{dataBase64:string,mimeType:"image/jpeg",caption:string}[])=>Promise<unknown>;
  candidates?:()=>string[];
  load:()=>Promise<{seq:number;body:string}|null>;
  commit:(seq:number,body:string)=>Promise<number|null>;
  saveBlob?:(key:string,bytes:Uint8Array,mime:string)=>Promise<string>;
  blobs?:()=>Promise<{key:string;bytes:number}[]>;
  dropBlob?:(key:string)=>Promise<unknown>;
  fragments?:()=>Promise<{digest:string;bytes:number}[]>;
  dropFragments?:(seq:number,digests:string[])=>Promise<unknown>;
  canSplit?:()=>Promise<boolean>;
  savePart?:(base64:string)=>Promise<string>;
  expandPart?:(part:Record<string,unknown>)=>Promise<void>;
  maxGroup?:4|8;
  expandBatch?:(parts:Record<string,unknown>[])=>Promise<void>;
};
export function dispatch(scope:Scope,port:Port,payload:string,ledger:Entry|null,delivery:unknown):Promise<string>;
export type Reply={status:number;data?:unknown;error?:string};
export function confirmedSnapshot(scope:Scope,stored:Entry|null,receipt:unknown):Promise<Record<string,unknown>|null>;
export function installationAction(scope:Scope,store:{
  load:()=>Promise<Entry|null>;
  compareAndSwap:(scope:Scope,seq:number,next:Entry)=>Promise<boolean>;
}):(caller:unknown,request:unknown)=>Promise<Reply>;
export function deliveredSnapshot(scope:Scope,ledger:Entry|null,decision:unknown):Promise<Record<string,unknown>|null>;
export function deliveryData(scope:Scope,caller:unknown,records:{ledger:Entry;review:unknown;approval:unknown}):Promise<Reply>;
export function syncRequest(report:Pick<Scope,"target"|"version"|"build">&{progress:unknown[];checks?:unknown[];authorizationLog?:unknown},scope:Scope,previous:Pick<Entry,"seq"|"hash">|null,phase?:string):unknown;
export function inspectBody(body:string):Record<string,number>;
export type ServiceInput=Record<string,unknown>;
type Binding={
  mode:"direct";completion:"inline"|"lookup";
  prepare:(input:ServiceInput)=>object;
  invoke:(args:object)=>Promise<unknown>;
};
export type Bindings=Partial<Record<string,Binding>>;
type Access={authorize:(branch:string,input:ServiceInput)=>Promise<boolean>};
type Routes<T>=Record<"write"|"associate"|"image"|"conversation"|"summarize"|"transcribe"|"dictation"|"video"|"longVideo"|"editing",(input:ServiceInput)=>Promise<T>>;
export function probeServices(bindings:Bindings,access:Access):Routes<{branch:string;stopAt:string;dispatchCount:number;readOnly?:boolean}>;
export function bindServices(bindings:Bindings,access:Access):Routes<unknown>;
export function mediaRequest(branch:string,input:ServiceInput):ServiceInput;
export function conditionalStore(load:(scope:Scope)=>Promise<Scope & {seq:number;body:string;entryReady:boolean}>,commit:(scope:Scope,seq:number,body:string)=>Promise<number|null>):object;
export function importTables(store:object,scope:Scope,rows:unknown[],session:string,round:number):Promise<{importRound:number;committed:true;idMap:Record<string,Record<string,string>>}>;
export function prepareMedia(branch:string,input:ServiceInput,grant:unknown):ServiceInput;
export function video2Request(branch:string,input:ServiceInput,grant:unknown):ServiceInput;
export function video2Job(job:unknown,expectedId?:string):ServiceInput;
export const transferPartsDDL:string;
export function inspectTransfer(body:string,splitMedia?:boolean,readStored?:(digest:string)=>Promise<string>):Promise<{records:number;files:number;bytes:number}>;

type VideoJob={id:string;status:"queued"|"in_progress"|"completed"|"failed"};
export function video2Api(options?:{
  enabled?:boolean;apiKey?:string;transport:(url:string,options:RequestInit)=>Promise<Response>;
  jobs:{
    resolve:(branch:string,id:string)=>unknown;
    reserve:(branch:string,id:string,body:ServiceInput)=>Promise<boolean>;
    load:(id:string)=>Promise<VideoJob|null>;
    save:(id:string,job:VideoJob)=>Promise<boolean>;
  };
}):null|{
  binding:(branch:string)=>{model:"muse-video-2.0";resolve:(id:string)=>unknown;
    prepare:(body:ServiceInput,id:string)=>object;invoke:(args:object)=>Promise<VideoJob>};
  poll:(id:string)=>Promise<VideoJob>;
  content:(id:string)=>Promise<ReadableStream<Uint8Array>>;
};

export type MediaKind="transcribe"|"dictation"|"referenceImage"|"video"|"longVideo"|"editing";
export const mediaKinds:MediaKind[];
export type MediaJob={branch:MediaKind;requestId:string;project:string;body:ServiceInput};
export function image2Api(options?:{
  enabled?:boolean;apiKey?:string;transport:(url:string,options:RequestInit)=>Promise<Response>;
  jobs:{
    resolve:(key:string)=>unknown;
    claim:(job:MediaJob)=>Promise<boolean>;
    save:(key:string,webpBase64:string)=>Promise<unknown>;
  };
}):null|NonNullable<ReturnType<typeof mediaProviders>["referenceImage"]>;
export function mediaProviders(ports?:Partial<Record<MediaKind,{
  resolve:(key:string)=>unknown;
  claim:(job:MediaJob)=>Promise<boolean>;
  send:(job:MediaJob)=>Promise<unknown>;
}>>):Partial<Record<MediaKind,{
  resolve:(key:string)=>unknown;
  prepare:(request:ServiceInput,key:string,grant:unknown)=>object;
  invoke:(job:object)=>Promise<unknown>;
}>>;
