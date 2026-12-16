import { Picture } from './Media';
import { useState } from 'react';
import type { Asset, FileRow } from '../shared/model';
import { fileUrl, invalidate, q, useQuery } from './api';
import { t } from './i18n';
import { Icon, Sheet } from './ui';
import './writing.css';

export type WritingRef = { id:string; version:number; title:string; image?:string };
export function writingRef(asset:Asset, files:FileRow[]):WritingRef {
  const image = asset.files.find(id => files.some(f => f.id===id && /^image\/(jpeg|png|gif|webp)$/.test(f.mime)));
  return {id:asset.id, version:asset.updated_at, title:asset.title, image};
}

export function WritingRail({value,onChange}:{value:WritingRef[];onChange:(refs:WritingRef[])=>void}) {
  const [open,setOpen]=useState(false);
  const [search,setSearch]=useState('');
  const assets=useQuery<Asset[]>(open?q('assets'):null);
  const files=useQuery<FileRow[]>(open?q('files'):null);
  const matches=assets.data?.filter(a=>[a.title,a.body,...a.tags].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  const remove=(id:string)=>onChange(value.filter(r=>r.id!==id));
  return <div className="composer-rail writing-rail">
    <button className="icon-btn" aria-label={t('添加参考')} data-tip={t('素材库')} onClick={()=>{invalidate(q('assets'),q('files'));setSearch('');setOpen(true);}}><Icon name="plus"/></button>
    <div className="rail-items">{value.map(r=>
      <button key={r.id} className="writing-chip" title={r.title} aria-label={t('移除参考 {name}',{name:r.title})} onClick={()=>remove(r.id)}>
        {r.image?<Picture src={fileUrl(r.image)} alt=""/>:<Icon name="text" size={16}/>}
        <span>{r.title}</span><Icon name="close" size={14}/>
      </button>)}</div>
    <Sheet open={open} onClose={()=>setOpen(false)}>
      <div className="stack writing-picker">
        <div className="between"><strong className="h2">{t('素材库')}</strong>
          <button className="btn line" onClick={()=>setOpen(false)}>{t('完成')}</button></div>
        <input className="input" type="search" aria-label={t('搜索素材')} placeholder={t('搜索素材')} value={search} onChange={e=>setSearch(e.target.value)}/>
        {assets.error || files.error || (matches && files.data ? <div className="writing-options">
          {!matches.length && <div className="muted">{t('暂无素材')}</div>}
          {matches.map(a=>{
            const ref=writingRef(a,files.data!);
            const selected=value.some(r=>r.id===a.id);
            return <button key={a.id} aria-pressed={selected} disabled={!selected && (value.length>=12 || (!ref.image&&!a.body?.trim()))}
              onClick={()=>selected?remove(a.id):onChange([...value,ref])}>
              {ref.image?<Picture src={fileUrl(ref.image)} alt="" loading="lazy"/>:<Icon name="text"/>}
              <span><b>{a.title}</b><small>{ref.image?a.body:a.body?.trim()?t('仅文字')+' · '+a.body:t('素材缺少文字说明')}</small></span>
              <Icon name={selected?'check':'plus'} size={18}/>
            </button>;
          })}
        </div>:<span className="spinner"/>)}
      </div>
    </Sheet>
  </div>;
}
