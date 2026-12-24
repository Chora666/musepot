import type {ComponentType} from "react";
type Response=Promise<{result:string}>;
type Invoke=(input:{payload:string})=>Response;
export function makeLab(api:{
  suiteBegin:(args:{phrase:string})=>Response;
  suiteChunk:(args:{session:string;id:string;index:number;data:string})=>Response;
  runSuite:(args:{session:string;phrase:string})=>Response;
  suiteRead:(args:{kind:"state"|"B01";index:number})=>Response;
  suiteExport:(args:{index:number})=>Response;
  audit:(args:Record<string,never>)=>Response;
  verifyServices:(args:Record<string,never>)=>Response;
  inspect:(args:Record<string,never>)=>Response;
  transition:(args:{op:"start"|"activate"|"seal";phrase:string})=>Response;
  musepot:Invoke;
  preview:Invoke;
},installed:ComponentType):ComponentType;
