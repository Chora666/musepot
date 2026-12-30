import { useEffect, useState } from 'react';
import { warmStart, q } from './api';
import { useRoute } from './router';
import { t } from './i18n';
import { MusePotLogoSvg, MusePotPotSvg, useReducedMotion } from './MusePot';
import { App } from './App';
import { inPrivateSpace, inSpace } from './transport';
import { AboutButton } from './ui';

function firstReads(page: string, id?: string) {
  switch (page) {
    case 'canvas': return id ? [q('canvases')+'/'+id, q('canvas_nodes',{canvas_id:id}), q('canvas_edges',{canvas_id:id})] : [q('canvases'), q('projects')];
    case 'library': return [q('assets')];
    case 'projects': return [q('projects')+(id ? '/'+id : '')];
    case 'ideas': return [q('ideas')+(id ? '/'+id : '')];
    default: return inSpace()?[q('projects')]:[q('projects'), q('ideas')];
  }
}

// Only gate the initial read. Once mounted, the studio owns all subsequent navigation.
export function Startup({connected=true}:{connected?:boolean}) {
  const [ready, setReady] = useState(false);
  return ready ? <App/> : <Opening enter={setReady} connected={connected}/>;
}

function Opening({enter,connected}: {enter:(ready:boolean)=>void;connected:boolean}) {
  const {path:[page,id]}=useRoute();
  const [state,setState]=useState<'fast'|'waiting'|'error'>('fast');
  const [attempt,retry]=useState(0);
  const reduced=useReducedMotion();
  // Only retry a failed cold start on a new ready edge. A fresh failure
  // must not cause another attempt without an explicit user action.
  useEffect(()=>{
    if(connected&&state==='error'&&attempt===0){setState('waiting');retry(1);}
  },[connected]);
  useEffect(()=>{
    const controller=new AbortController();
    const waiting=setTimeout(()=>setState('waiting'),180);
    // Two 30s reads and one recovery probe sequence (up to 19s), plus scheduling margin.
    const timeout=setTimeout(()=>{controller.abort();setState('error');},inSpace()?82000:12000);
    warmStart(firstReads(page,id),controller.signal).then(()=>{
      if(!controller.signal.aborted)enter(true);
    },()=>{
      if(!controller.signal.aborted){controller.abort();setState('error');}
    }).finally(()=>{clearTimeout(waiting);clearTimeout(timeout);});
    return ()=>{clearTimeout(waiting);clearTimeout(timeout);controller.abort();};
  },[page,id,attempt,enter]);
  if(state==='fast')return null;
  const failed=state==='error';
  const restoring=page==='canvas'&&id;
  return <main className="studio-opening">
    <section>
      {!reduced&&<MusePotPotSvg mood={failed?'idle':'cooking'} width={93}/>}
      <MusePotLogoSvg height={32}/>
      <div role={failed?'alert':'status'} aria-label={!failed&&!restoring?t('正在打开工作台…'):undefined}>
        {failed?t('暂时无法打开工作台，请检查连接'):restoring?t('正在打开画布…'):t('烹饪中…')}
      </div>
      {inSpace()&&!failed&&!page&&<span>{t('正在读取项目…')}</span>}
      {failed&&<button className="btn primary" onClick={()=>{setState('waiting');retry(n=>n+1);}}>{t('重试')}</button>}
      {failed&&inPrivateSpace()&&<AboutButton/>}
    </section>
  </main>;
}
