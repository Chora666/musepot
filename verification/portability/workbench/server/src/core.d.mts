type Scope={user:string;target:string;version:string;build:string;job:string};
type Entry={seq:number;hash:string;report:{progress:unknown[]}};
type Port={
  load:()=>Promise<{seq:number;body:string}|null>;
  commit:(seq:number,body:string)=>Promise<number|null>;
};
export function dispatch(scope:Scope,port:Port,payload:string,ledger:Entry|null):Promise<string>;
export function advance(scope:Scope,previous:Entry|null):Promise<Entry>;
export function inspectBody(body:string):Record<string,number>;
