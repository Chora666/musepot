import '../src/migrate';
import '../src/styles.css';
import '../src/studio.css';
import '../src/musepot.css';
import './space.css';
import { useEffect, useState, type ReactNode } from 'react';
import { AboutTools } from '../src/ui';
import { t } from '../src/i18n';
import { invalidate, retryInterrupted } from '../src/api';
import { retryInterruptedMedia, useInterruptedMedia } from '../src/Media';
import { restorePrivateDrafts, settleDrafts } from '../src/drafts';
import { saveFrom } from '../src/download';
import { Startup } from '../src/Startup';
import { MusePotProvider } from '../src/MusePot';
import { bindSpace } from '../src/transport';
import { createTransport, type Encode, type Invoke, type LinkState } from './bridge';

// The host imports this factory once, outside React's render cycle.
export async function createWorkspace(invoke: Invoke, encode: Encode, personal=false, ledger?:string) {
  const transport=createTransport(invoke, encode, personal);
  bindSpace(transport, personal);
  if(personal&&ledger)await restorePrivateDrafts(ledger);
  // Existing attachment links are also used inside dialogs rendered via portals.
  document.addEventListener('click', event => {
    const link=event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[download]');
    if (!link || event.defaultPrevented) return;
    const url=link.getAttribute('href');
    if (!url?.startsWith('/api/files/')) return;
    event.preventDefault();
    saveFrom(url,link.download || '',null);
  });
  return function MusePotSpace({aboutTools}:{aboutTools?:ReactNode}) {
    const [link,setLink]=useState<LinkState>('ready');
    const [shown,setShown]=useState(false);
    const mediaInterrupted=useInterruptedMedia();
    const lost=link==='checking'||link==='offline';
    // Most drops recover within a second or two. Count only the time the page is in view.
    useEffect(()=>{
      if(!lost)return;
      let timer:number|undefined;
      const wait=()=>{
        window.clearTimeout(timer);
        setShown(false);
        if(!document.hidden)timer=window.setTimeout(()=>setShown(true),3000);
      };
      wait();
      document.addEventListener('visibilitychange',wait);
      return ()=>{window.clearTimeout(timer);document.removeEventListener('visibilitychange',wait);};
    },[lost]);
    useEffect(()=>{
      let timer:number|undefined;
      let offline=false;
      const stop=transport.watch((state,moved)=>{
        setLink(state);
        window.clearTimeout(timer);
        if(state==='offline')offline=true;
        if(state==='changed'||state==='denied')offline=false;
        if(state==='ready'){
          if(moved)invalidate('');
          retryInterrupted();
          // Let a failed media request settle even when the probe responds immediately.
          // A healthy heartbeat alone must not loop on a persistently failing file.
          timer=window.setTimeout(()=>{
            const restored=offline;
            offline=false;
            retryInterruptedMedia(restored);
          },0);
        }
      },settleDrafts);
      return ()=>{window.clearTimeout(timer);stop?.();};
    },[]);
    return <div id="mp-space">
      {link==='ready'&&mediaInterrupted&&<div className="mp-connection" role="status">
        <button onClick={()=>retryInterruptedMedia(true)}>{t('重新读取媒体')}</button>
      </div>}
      {link!=='ready'&&(shown||!lost)&&<div className="mp-connection" role="status">
        <span>{link==='checking'?t('正在恢复连接…'):link==='changed'?t('版本已变化，请先复制未同步内容，再重开核对。'):
          link==='denied'?t('请使用空间所有者账号重新打开。'):t('连接已中断，请保留当前页面。')}</span>
        {link!=='checking'&&<button data-host-wake="" onClick={()=>void transport.check()}>{t('检查连接')}</button>}
      </div>}
      <AboutTools.Provider value={aboutTools}>
        <MusePotProvider><Startup connected={link==='ready'}/></MusePotProvider>
      </AboutTools.Provider>
    </div>;
  };
}
