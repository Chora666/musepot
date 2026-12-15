import { t } from './i18n';
import { type ReactNode, type Ref, useState } from 'react';
import { Icon, Select } from './ui';
import { useDraft } from './drafts';
import { openAi } from './ai';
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
  controls: ReactNode;
  label: string;
  disabled: boolean;
  submit: ()=>void;
  close: ()=>void;
}

export function NodeComposer({heading,rail,field,fieldLabel='提示词',value,placeholder,change,children,controls,label,disabled,submit,close}:ComposerProps){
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
    {controls && <div className="composer-controls">
      {controls}
      <button className="btn primary run-generation" disabled={disabled} onClick={submit}>
        <Icon name="up" size={20}/><span>{label}</span>
      </button>
    </div>}
  </div>;
}

const writingActions=[['write','自由创作'],['shot_prompt','六段式镜头提示词'],['diverge','发散'],['story','成故事'],['dialogue','优化对白'],['emotion','增强情感']];

export function TextComposer({node,projectId,close,heading}:{node:CanvasNode;projectId?:string;close:()=>void;heading:(modes:ReactNode)=>ReactNode}){
  const [generating,setGenerating]=useState(false);
  const [v,patch]=useDraft('canvas_nodes',node);
  const [action,choose]=useState(writingActions[0][0]);
  const {text='',prompt=''}=v.data;
  const setText=(next:string)=>patch({data:{...v.data,text:next}});
  return <NodeComposer heading={heading(
    <div className="output-types" role="group" aria-label={t('文本模式')}>
      <button aria-pressed={!generating} onClick={()=>setGenerating(false)}>{t('正文')}</button>
      <button aria-pressed={generating} onClick={()=>setGenerating(true)}>{t('文本生成')}</button>
    </div>
  )}
    fieldLabel={t(generating?'提示词':'文本内容')}
    value={generating?prompt:text} placeholder={t(!generating?'输入文本…':text.trim()?'描述修改要求…':'描述想写的内容…')}
    change={generating?prompt=>patch({data:{...v.data,prompt}}):setText}
    controls={generating&&<Select bare label={t('写作方式')} value={action} onChange={choose}
      options={writingActions.map(([key,label])=>[key,label])}/>}
    label={t('生成文本')} disabled={!text.trim()&&!prompt.trim()} close={close}
    submit={()=>openAi({text:[text,prompt].filter(Boolean).join('\n\n'),
      projectId,
      action,
      modes:['replace','append','new-idea','copy'],onApply:r=>{
        if(r.kind==='text'){
          setText(r.mode==='append'&&text.trim()?text+'\n\n'+r.text:r.text);
          setGenerating(false);
        }
      }})}/>;
}
