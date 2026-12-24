// Compile against the builder's actual ctx in strict mode. Type-only, no SDK calls.
export type MediaContract = {
  tool: {
    generate_media(prompt:string, options?:{
      orientation?:'square'|'landscape'|'portrait', key?:string
    }): Promise<{blobKey:string,url:string,contentType:string,bytes:number}>
  }
  agent: {
    spawnTask(message:string, options?:{
      expectsAction?:string,dedupeKey?:string,allowParallel?:boolean
    }):Promise<{ok:true,taskId:string,agentId:string,messageId:string}|{ok:false,error:string}>
    status(taskId:string):Promise<{
      taskId:string,status:'queued'|'running'|'completed'|'failed'|'not_found',
      returnContractStatus?:'not_expected'|'pending'|'satisfied'|'unsatisfied'
    }>
  }
  blobs: object
}
type Untyped<T> = 0 extends (1 & T) ? true : false
export type CheckSDK<T extends MediaContract> =
  true extends Untyped<T> | Untyped<T['tool']> | Untyped<T['agent']> | Untyped<T['blobs']>
  | Untyped<T['tool']['generate_media']> | Untyped<T['agent']['spawnTask']> | Untyped<T['agent']['status']>
  ? never : true
