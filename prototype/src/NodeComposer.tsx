import { t } from './i18n';
import { type ReactNode, type Ref, useRef, useState } from 'react';
import { Icon } from './ui';
import { useDraft } from './drafts';
import { TemplateButton } from './TemplateButton';
import { WritingRail, type WritingRef } from './WritingRail';
import { openAi, type ApplyMode } from './ai';
import type { CanvasNode } from '../shared/model';

interface ComposerProps {
  heading: ReactNode;
  rail?: ReactNode;
  field?: Ref<HTMLTextAreaElement>;
  fieldLabel?: string;
  value: string;
  placeholder: string;
  change: (value:string)=>void;
  children?: ReactNode;
  failure?: string;
  controls: ReactNode;
  label: string;
  assistant?: boolean;
  disabled: boolean;
  reason?: string;
  submit: ()=>void;
  close: ()=>void;
}

export function NodeComposer({heading,rail,field,fieldLabel='提示词',value,placeholder,change,children,failure,controls,label,assistant,disabled,reason,submit,close}:ComposerProps){
  return <div className="stack">
    <div className="between node-heading">
      {heading}
      <button className="icon-btn" onClick={close} aria-label={t('关闭')}><Icon name="close"/></button>
    </div>
    <div className="stack gen-fields">
      {rail}
      <textarea ref={field} className="plain composer-text" rows={3} aria-label={t(fieldLabel)}
        placeholder={placeholder} value={value} onChange={e=>change(e.target.value)}/>
      {children}
    </div>
    {failure && <div role="alert" style={{color:'var(--danger)',fontSize:14,flex:'none'}}>{failure}</div>}
    {controls && <div className="composer-controls">
      {controls}
      <button className={'btn primary '+(assistant?'open-assistant':'run-generation')} data-agent-action={assistant?'write':fieldLabel==='剪辑要求'?'edit':'generate'} data-reason={reason} disabled={disabled} onClick={submit}>
        <Icon name={assistant?'ai':'up'} size={20}/><span>{label}</span>
      </button>
    </div>}
  </div>;
}

export function TextComposer({node,projectId,close,heading,create}:{node:CanvasNode;projectId?:string;close:()=>void;heading:(tools:ReactNode)=>ReactNode;create:(text:string)=>Promise<void>}){
  const [v,patch]=useDraft('canvas_nodes',node);
  const [assets,setAssets]=useState<WritingRef[]>([]);
  const field=useRef<HTMLTextAreaElement>(null);
  const {text='',prompt=''}=v.data;
  const setText=(next:string)=>patch({data:{...v.data,text:next}});
  const selected=()=>text.slice(field.current?.selectionStart,field.current?.selectionEnd);
  function assist(){
    const part=selected();
    const start=field.current?.selectionStart??0;
    const end=start+part.length;
    const edits:ApplyMode[]=part?['replace','after']:text.trim()?['append','replace-body']:['replace-body'];
    openAi({text:part||text,brief:prompt,assets,onAssets:setAssets,projectId,
      modes:[...edits,'new-node','new-idea','copy'],
      onApply:async r=>{
        if(r.kind!=='text')return;
        if(r.mode==='new-node')return create(r.text);
        if(!field.current || field.current.value!==text)throw Error('正文已变化，请重新选择');
        if(r.mode==='replace')setText(text.slice(0,start)+r.text+text.slice(end));
        else if(r.mode==='after')setText(text.slice(0,end)+r.text+text.slice(end));
        else setText(r.mode==='append'?text+'\n\n'+r.text:r.text);
      }});
  }
  return <NodeComposer heading={heading(<WritingRail value={assets} onChange={setAssets}/>)}
    field={field} fieldLabel="文本内容" value={text} placeholder={t('输入文本…')} change={setText}
    controls={<TemplateButton projectId={projectId} draft={()=>selected()||text} assets={assets}/>}
    assistant label={t('AI 助手')} disabled={false} close={close} submit={assist}/>;
}
