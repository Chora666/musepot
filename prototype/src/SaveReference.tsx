import { useState } from 'react';
import { api, invalidate, q, useQuery } from './api';
import { t } from './i18n';
import { Icon } from './ui';
import type { Asset } from '../shared/model';

export function SaveReference({file,title}:{file:string;title:string}){
  const {data}=useQuery<Asset[]>(q('assets',{kind:'reference'}));
  const [state,set]=useState<'ready'|'saving'|'saved'|'error'>('ready');
  const saved=state==='saved'||data?.some(a=>a.files.includes(file));
  const busy=state==='saving';
  const label=t(saved?'已存入素材库 · 参考':state==='error'?'入库失败，点按重试':'存入素材库');
  async function save(){
    if(saved||busy)return;
    set('saving');
    try{
      await api('/api/library/reference',{body:{file,title},signal:AbortSignal.timeout(10000)});
      invalidate('/api/t/assets', '/api/t/files');
      set('saved');
    }catch{set('error');}
  }
  return <button type="button" className={'btn save-reference'+(saved?' saved':'')} aria-label={label}
    aria-live="polite" title={label} disabled={busy||saved} onClick={save}>
    {busy?<span className="spinner"/>:<Icon name={saved?'check':state==='error'?'refresh':'library'} size={16}/>}
    <span>{t(saved?'已入库':state==='error'?'重试':'入库')}</span>
  </button>;
}
