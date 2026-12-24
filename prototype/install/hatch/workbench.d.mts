import type {ComponentType} from "react";
type Invoke=(input:{payload:string})=>Promise<{result:string}>;
export function createApp(api:{musepot:Invoke}):ComponentType;
