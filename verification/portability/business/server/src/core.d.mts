export function tableHash():Promise<string>;
export function chunkHash(data:string):Promise<string>;
type Scope={user:string;target:string;version:string;build:string};
export function seed():{body:string;files:[string,string][]};
export function execute(scope:Scope,
 load:()=>Promise<Scope & {seq:number;body:string;entryReady:boolean}>,
 commit:(scope:Scope,seq:number,body:string)=>Promise<number|null>,
 files:[string,string][],artifact:(id:string,data:Uint8Array)=>Promise<void>):
 Promise<{results:Record<string,unknown>;blocked:string|null;reason?:number|string}>;
