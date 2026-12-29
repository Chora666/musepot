import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { PrivateUpdates } from './Updates';
import { revision } from '../../version.json';
import { mountProgress } from '../install/view.mjs';
import { readInstallation, type Encode, type Invoke } from './bridge';
import { readSnapshot } from '../src/transport';
import { t } from '../src/i18n';

function ReadLog(){
  const [lines,set]=useState<string[]>();
  return <div className="mp-reads">
    <button data-host-wake="" aria-expanded={!!lines} onClick={()=>set(lines?undefined:readSnapshot())}>{t('读取记录')}</button>
    {lines&&<section>
      <strong>{t('本页最近的读取 · 最新在前')}</strong>
      <p>{t('仅在本页保留。重新展开可更新。')}</p>
      <pre>{lines.join('\n')||t('暂无记录')}</pre>
    </section>}
  </div>;
}

export function createMusePot(invoke: Invoke, encode: Encode, markup: string) {
  // Never rebind a trial document to production, even after delivery in another tab.
  const Workspace = lazy(async () => {
    const { createWorkspace } = await import('./workspace');
    return { default: await createWorkspace(invoke, encode) };
  });
  let history: string[] = [];
  let session: {personal:boolean;hash:string;build:string;component:typeof Workspace} | undefined;
  return function MusePotSpace() {
    const host = useRef<HTMLDivElement>(null);
    const [ready, setReady] = useState(false);
    const [trial, setTrial] = useState<typeof Workspace | null>(null);
    const [banner, setBanner] = useState('');
    const [back, setBack] = useState('');
    useEffect(() => {
      if (ready || trial) return;
      const element = host.current!;
      const root = element.shadowRoot ?? element.attachShadow({mode:'open'});
      root.innerHTML = markup;
      let build = session?.build;
      let synchronized = false;
      async function read(signal: AbortSignal,recovering=false) {
        const { result } = await readInstallation(invoke,revision,signal,undefined,recovering);
        signal.throwIfAborted();
        const { status, data } = JSON.parse(result);
        const empty = status === 503 && data?.phase === 'awaitingSync' && data.entryReady === false && !synchronized;
        if ((!empty && (status !== 200 || data?.phase === 'awaitingSync')) ||
            data?.version !== revision || typeof data.build !== 'string' || !/^mp-[a-f0-9]{64}$/.test(data.build) ||
            (build && data.build !== build)) throw Object.assign(Error('Installation status unavailable'),{status});
        build = data.build;
        if (data.privateInstalled && Array.isArray(data.upgrades)) history = data.upgrades.filter((v:string)=>v!==revision);
        if (!empty) synchronized = true;
        return data;
      }
      async function startCheck() {
        if (!build || synchronized) throw Error('Check unavailable');
        const { result } = await invoke({payload:JSON.stringify({
          op:'ownerCheck',version:revision,build,confirm:'save-owner-check'
        })});
        if (JSON.parse(result).status !== 201) throw Error('Check not confirmed');
      }
      async function record(checkedAt:number, previous:string|null) {
        if (!build || !synchronized) throw Error('Record unavailable');
        const { result } = await invoke({payload:JSON.stringify({
          op:'ownerInstall',version:revision,build,checkedAt,previous,
          confirm:previous===null?'initialize-ledger':'confirm-readback'
        })});
        if (JSON.parse(result).status !== 201) throw Error('Write not confirmed');
      }
      const workspaceCall=(hash:string,mode:string,personal:boolean,request?:unknown,signal?:AbortSignal) => {
        if(!build || !synchronized) throw Error('Trial unavailable');
        if(personal&&mode==='status'&&signal)return readInstallation(invoke,revision,signal,{build,hash});
        return invoke({payload:JSON.stringify({op:personal?'ownerPrivate':'ownerTrial',version:revision,build,hash,mode,request})},signal);
      };
      return mountProgress(root, read, () => session ? false : setReady(true), startCheck, record, {
        // A return from the workspace explicitly requests the details page.
        openOnLoad: !session,
        async call(hash:string,mode:string,personal=false,signal?:AbortSignal) {
          const timeout=mode==='status'&&!personal?AbortSignal.timeout(8000):undefined;
          const {result}=await workspaceCall(hash,mode,personal,undefined,
            timeout&&signal?AbortSignal.any([timeout,signal]):timeout??signal);
          const reply=JSON.parse(result);
          if(reply.status!==(mode==='status'?200:201))throw Error('Trial not confirmed');
          return reply.data;
        },
        enter(hash:string,label:string,returnText:string,personal=false) {
          setBanner(label);
          setBack(returnText);
          if(!build || (session && (session.personal!==personal || session.hash!==hash || session.build!==build))) throw Error('Reopen space');
          session ??= {personal,hash,build,component:lazy(async()=>{
            const {createWorkspace}=await import('./workspace');
            return {default:await createWorkspace(({payload},signal)=>workspaceCall(hash,'rpc',personal,JSON.parse(payload),signal),encode,personal,personal?hash:undefined)};
          })};
          setTrial(session.component);
        }
      });
    }, [ready,trial]);
    if (trial) {
      const Trial = trial;
      if (session?.personal) {
        return <Suspense fallback={null}><PrivateUpdates hash={session.hash} build={session.build} invoke={invoke} history={history}>
          {updates=><Trial aboutTools={<div className="mp-private-tools">
            <button type="button" className="btn line" onClick={()=>setTrial(null)}>{back}</button>
            <ReadLog/>
            {updates}
          </div>}/>}
        </PrivateUpdates></Suspense>;
      }
      return <div key="trial" className="mp-trial">
        <aside><span>{banner}</span><ReadLog/><button type="button" onClick={()=>setTrial(null)}>{back}</button></aside>
        <Suspense fallback={null}><Trial /></Suspense>
      </div>;
    }
    return ready ? <Suspense fallback={null}><Workspace /></Suspense> :
      <div key="installer" hidden ref={host} />;
  };
}
