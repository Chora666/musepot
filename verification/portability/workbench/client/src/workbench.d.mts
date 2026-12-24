import type {ComponentType} from "react";
type Response=Promise<{result:string}>;
export function makeLab(api:{
  inspect:(args:Record<string,never>)=>Response;
  transition:(args:{op:"start"|"activate"|"seal";phrase:string})=>Response;
  musepot:(args:{payload:string})=>Response;
}):ComponentType;
