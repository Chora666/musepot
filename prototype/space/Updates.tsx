import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { revision } from '../../version.json';
import { t } from '../src/i18n';
import { toast } from '../src/ui-store';
import type { Invoke } from './bridge';

const release = 'https://github.com/Chora666/musepot/releases';
const version = /^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/;
type Reminder = {daily:boolean;checked:number;latest:string;delay:number;running:boolean;failed:boolean;notify:boolean};
type Mode = 'read'|'on'|'off'|'auto'|'check';
const newer = (v: string) => !!v && v.localeCompare(revision,'en',{numeric:true}) > 0;

// The owner RPC is independent of startup. It checks the durable preference before each automatic lookup.
export function PrivateUpdates({hash,build,invoke,history,children}: {
  hash:string; build:string; invoke:Invoke; history:string[]; children:(tools:ReactNode)=>ReactNode
}) {
  const [pref,setPref] = useState<Reminder>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [copy,setCopy] = useState('');
  const request = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const run = useCallback(async function update(mode:Mode) {
    if(request.current || (mode==='auto' && document.hidden))return;
    clearTimeout(timer.current);
    const controller=new AbortController();
    request.current=controller;
    setBusy(true);
    setError('');
    setCopy('');
    const timeout=setTimeout(()=>controller.abort(),20000);
    try{
      const payload=JSON.stringify({op:'ownerPrivate',version:revision,build,hash,mode:'updates-'+mode});
      const {result}=await invoke({payload},controller.signal);
      controller.signal.throwIfAborted();
      const {status,data:p}:{status:number;data:Reminder}=JSON.parse(result);
      if(status!==200 || typeof p.daily!=='boolean'||typeof p.latest!=='string'||(p.latest&&!version.test(p.latest))||
        !Number.isSafeInteger(p.checked)||!Number.isSafeInteger(p.delay)||p.delay<0||
        (mode==='on'&&!p.daily)||(mode==='off'&&p.daily))throw Error();
      setPref(p);
      if(p.notify && !p.failed && newer(p.latest))toast(t('MusePot v{version} 可用，打开「关于」查看',{version:p.latest}));
      if(!document.hidden && (p.daily||p.running)){
        timer.current=setTimeout(()=>void update('auto'),Math.max(0,p.delay*1000));
      }
    }catch{
      if(request.current!==controller)return;
      setPref(undefined);
      setError(t('未能确认空间设置，请重新读取。'));
    }finally{
      clearTimeout(timeout);
      if(request.current===controller){
        request.current=null;
        setBusy(false);
      }
    }
  },[hash,build,invoke]);

  useEffect(()=>{
    function visible(){
      clearTimeout(timer.current);
      if(!document.hidden)void run('read');
    }
    visible();
    document.addEventListener('visibilitychange',visible);
    window.addEventListener('online',visible);
    return ()=>{
      document.removeEventListener('visibilitychange',visible);
      window.removeEventListener('online',visible);
      clearTimeout(timer.current);
      request.current?.abort();
      request.current=null;
    };
  },[run]);

  const {daily,latest='',checked=0,running,failed}=pref??{};
  const prompt=t('请先只读核对当前 MusePot v{from} 到 v{to} 的同空间升级条件。保留项目和素材，先备份并验证回退方案，等我确认才更新。不要重装或生成。',{from:revision,to:latest});
  return <>{children(<div className="mp-updates">
    <button className="btn line" disabled={busy||running} onClick={()=>void run(error?'read':'check')}>
      {busy||running?t('正在检查…'):error?t('重新读取设置'):t('检查更新')}
    </button>
    <label><input type="checkbox" checked={!!daily} disabled={!pref||busy} onChange={()=>void run(daily?'off':'on')}/>{t('前台每日检查')}</label>
    <small>{t('设置保存在此空间。仅在工作台可见时检查 GitHub，不自动安装。')}</small>
    <div role="status">{error || (failed?t('未能核实最新版本，可稍后重试或让 Muse 查询。') :
      newer(latest)?t('发现新版本 v{version}',{version:latest}) :
      latest===revision?t('已是最新正式版'):latest?t('当前版本高于公开正式版'):'')}</div>
    {checked>0 && <small>{t('上次检查')} · {new Date(checked*1000).toLocaleString()}</small>}
    {(error||failed)&&<a href={release+'/latest'} target="_blank" rel="noopener noreferrer">{t('查看 GitHub 正式版')}</a>}
    {!error && !failed && newer(latest) && <>
      <a href={release+'/tag/v'+latest} target="_blank" rel="noopener noreferrer">{t('查看更新说明')}</a>
      <button className="btn line" onClick={async()=>{
        try {await navigator.clipboard.writeText(prompt);setCopy(t('已复制，请发给 Muse'));} catch {setCopy(prompt);}
      }}>{t('复制升级请求')}</button>
      {copy && <p>{copy}</p>}
    </>}
    {history.length>0 && <small>{t('更新历史')} · {[...history,revision].map(v=>'v'+v).join(' → ')}</small>}
  </div>)}</>;
}
