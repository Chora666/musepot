// Compile the actual client against server request/response shapes, offline only.
// These declarations describe the minimum we consume. They cannot validate the SDK.
import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {resolve} from 'node:path';

test('strict local RPC contract with synthetic SDK declarations',()=>{
  const base=import.meta.dirname;
  const stubs=new Map(Object.entries({
    'local.d.ts':`
      declare module '@hatch/space-sdk' {
        import {z} from 'zod';
        export {z};
        export type SpaceDb<T>={all<U>(sql:unknown):Promise<U[]>};
        export type ActionsModule=Record<string,unknown>;
        export interface Ctx{
          viewer?:{source:"local";userId:string;ownerUserId:string;authenticated:boolean;spaceSlug:string;delegate?:unknown;onBehalfOf?:unknown;isOwner:boolean}|{source:"cloudflare"};
          slug:string;invocationId:string;db<T>():SpaceDb<T>
        }
        export function defineAction<I extends z.ZodType,O extends z.ZodType>(a:{
          description:string;request:I;response:O;handler(ctx:Ctx,args:z.infer<I>):Promise<z.infer<O>>
        }):(args:z.infer<I>)=>Promise<z.infer<O>>;
      }
      declare module 'drizzle-orm' { export function sql(s:TemplateStringsArray,...v:unknown[]):unknown; }
      declare module '@hatch/space-sdk/client' { export function SafeAreaTopScrim(props:{backgroundColor:string}):null; }
      declare module '@hatch/space-sdk/fields' { export function actionFields<T>():{startInsert:{phrase:{}}}; }
      declare module '@tanstack/react-query' {
        export function useQuery<T>(o:{queryKey:string[];queryFn:()=>Promise<T>}):{data?:T;isPending:boolean;isError:boolean};
        export function useQueryClient():{invalidateQueries(o:unknown):Promise<void>};
      }`,
    'client/src/api.ts':"export {Actions as api} from '../../server/src/actions';",
    'server/src/schema.ts':'export {};',
  }).map(([name,s])=>[resolve(base,name),s]));
  const options={noEmit:true,strict:true,skipLibCheck:true,noUnusedLocals:true,jsx:ts.JsxEmit.ReactJSX,
    moduleResolution:ts.ModuleResolutionKind.Bundler,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022};
  const host=ts.createCompilerHost(options);
  const {fileExists,readFile}=host;
  host.fileExists=p=>stubs.has(p)||fileExists(p);
  host.readFile=p=>stubs.get(p)??readFile(p);
  const program=ts.createProgram([...stubs.keys(),resolve(base,'client/src/App.tsx')],options,host);
  const errors=ts.getPreEmitDiagnostics(program);
  assert.equal(errors.length,0,ts.formatDiagnostics(errors,host));
});
