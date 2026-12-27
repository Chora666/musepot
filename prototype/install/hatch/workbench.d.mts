import type {ComponentType} from "react";
type Invoke=(input:{payload:string},signal?:AbortSignal)=>Promise<{result:string}>;
export function createApp(api:{musepot:Invoke}):ComponentType;
