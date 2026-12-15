import { useState } from 'react';
import { genres } from '../shared/genres';
import { resolveDirection, styles, type Direction } from '../shared/direction';
import type { Project } from '../shared/model';
import { db, invalidate, useQuery } from './api';
import { getLang, t } from './i18n';
import { Icon, Select, Sheet } from './ui';
import './direction.css';

type Props = {
  pid?:string; action?:string; text:string; template?:string; disabled?:boolean; badge?:boolean;
  local?:Direction; onApply?:(value:Direction)=>void;
};

export function DirectionPicker({pid,text,action,template,disabled,local,onApply,badge}:Props){
  const {data:project,error}=useQuery<Project>(pid?'/api/t/projects/'+pid:null);
  const [draft,setDraft]=useState<Direction>();
  const [base,setBase]=useState<Direction|null>();
  const [saving,setSaving]=useState(false);
  const [failure,setFailure]=useState('');
  const lang=getLang(), i=lang==='en'?1:0;
  const current=(pid?project?.direction:local)??{};
  const value=draft??current;
  const resolved=resolveDirection(value,text,lang,action??'script',template);
  const lens=action?resolved:resolveDirection(value,text,lang,'shots',template);
  const options=(rows:typeof genres|typeof styles):[string,string][]=>[
    ['',t('自动')],...rows.map(r=>[r.id,r.name[i]] as [string,string])];
  async function apply(){
    if(!draft)return;
    if(draft.genre===current.genre&&draft.style===current.style){setDraft(undefined);return;}
    setSaving(true);
    try {
      if(pid)await db.patch('projects',pid,{direction:draft},{base:{direction:base}});
      onApply?.(draft);
      setDraft(undefined);
    } catch(e){
      if(pid)invalidate('/api/t/projects/'+pid);
      setFailure(t((e as Error).message));
    }
    finally{setSaving(false);}
  }
  if(badge&&!draft&&(!project||(!current.genre&&!current.style)))return null;
  if(error&&!badge)return <div role="alert">{t(error)}</div>;
  if(pid&&!project)return null;
  const active=badge?resolveDirection(current,'',lang,'shots'):undefined;
  return <div className={badge?'film-badge':'film-picker'}>
    <button hidden={!!draft&&!badge} className={badge?'film-summary':'btn line'} aria-haspopup="dialog" disabled={disabled} onClick={()=>{
      setBase(project?.direction??null); setDraft(current); setFailure('');
    }}>
      {badge?<><Icon name="ai" size={14}/><span>{[active?.subject,active?.method].filter(Boolean).join(' · ')}</span></>:<span className="film-values">
        <span>{t('影视题材')} · <b>{resolved?.subject??t('自动')}</b></span>
        <span>{t('导演风格')} · <b>{resolved?.method??t('自动')}</b></span>
      </span>}
      <Icon name="down" size={badge?13:16}/>
    </button>
    {draft&&<Sheet open onClose={()=>{if(!saving)setDraft(undefined);}}>
      <div className="film-picker"><fieldset disabled={disabled||saving}>
      <div className="film-fields">
        <label>{t('影视题材')}<Select label={t('影视题材')} value={draft.genre??''} options={options(genres)}
          onChange={v=>setDraft({...draft,genre:v||undefined})}/></label>
        <label>{t('导演风格')}<Select label={t('导演风格')} value={draft.style??''} options={options(styles)}
          onChange={v=>setDraft({...draft,style:v||undefined})}/></label>
      </div>
      {resolved?.subject&&<div><b>{resolved.subject}</b> · {resolved.story??resolved.visual}</div>}
      {lens?.method&&<div><b>{lens.method}</b> · {lens.staging??[lens.camera,lens.sound].join(' · ')}</div>}
      {failure&&<div role="alert">{failure}</div>}
      <div className="row wrap">
        <button className="btn primary" onClick={apply}>{pid?t('应用到项目'):t('本次使用')}</button>
        <button className="btn ghost" onClick={()=>setDraft(undefined)}>{t('取消')}</button>
      </div>
      </fieldset></div>
    </Sheet>}
  </div>;
}
