import { useEffect, useRef, useState } from 'react';
import { api, invalidate } from '../api';
import { t } from '../i18n';
import { nav } from '../router';
import { Icon } from '../ui';

const endpoint='/api/projects/import';
const standard='https://github.com/Chora666/musepot/blob/main/docs/project-package.md';
type Result = {ok:true;token:string;title:string;shots:number;boards:number;files:number}
  | {ok:false;issue:{path:string;expected:string;actual:string}};

export function ProjectImport({close, busy, setBusy, importing, toggle}:{importing:boolean;toggle:(v:boolean)=>void;close:()=>void;busy:boolean;setBusy:(b:boolean)=>void}){
  const input=useRef<HTMLInputElement>(null);
  const [result,setResult]=useState<Result>();
  const [error,setError]=useState('');
  const [name,setName]=useState('');
  const token=result?.ok?result.token:null;
  useEffect(()=>()=>{if(token)void api(endpoint+'/'+token,{method:'DELETE'}).catch(()=>{});},[token]);
  async function inspect(file:File){
    toggle(true);setBusy(true);setError('');setName(file.name);setResult(undefined);
    try { setResult(await api<Result>(endpoint,{raw:file})); }
    catch { setError(t('无法读取交接包，请重试。')); }
    finally { setBusy(false); }
  }
  async function confirm(){
    if(!token||busy)return;
    setBusy(true);
    try {
      const {id}=await api<{id:string}>(endpoint+'/'+token,{method:'POST'});
      invalidate('/api/');close();nav('/projects/'+id);
    }catch{setError(t('请先检查项目列表，再重新选择交接包。'));setResult(undefined);}
    finally{setBusy(false);}
  }
  const problem=result&&!result.ok?result.issue:null;
  const report=problem?[
    t('MusePot 项目交接包校验报告'),name.replace(/[\r\n]/g,' '),'',
    t('检查位置')+' · '+problem.path,t('预期')+' · '+problem.expected,t('实际')+' · '+problem.actual,'',
    problem.path==='manifest.json.version'?t('仅支持新版 v2。请在原工作台更新后重新导出。'):
    problem.path.includes('missing')?t('请在原项目补齐缺失原件，再重新导出。'):
    t('请核对上述项目，重新导出原始 ZIP，勿拆包修改。'),
    '',t('详情请看标准版导出包的数据。'),
  ].join('\n'):'';
  return <div className="stack" style={{borderTop:'1px solid var(--line)',paddingTop:12,overflowWrap:'anywhere'}}>
    <input ref={input} hidden type="file" accept=".zip,application/zip" onChange={e=>{
      const file=e.target.files?.[0];e.target.value='';if(file)void inspect(file);
    }}/>
    {error&&<div role="alert">{error}</div>}
    {report&&<>
      <strong role="alert">{t('格式校验不合格，详情请见报告。')}</strong>
      <div className="sub" style={{whiteSpace:'pre-wrap',maxHeight:'48dvh',overflow:'auto',lineHeight:1.55}}>
        {report.slice(0,report.lastIndexOf('\n')+1)}<a href={standard} target="_blank" rel="noreferrer">{t('详情请看标准版导出包的数据。')}</a>
      </div>
      <a className="btn" download="MusePot-report.txt" href={'data:text/plain;charset=utf-8,'+encodeURIComponent(report+'\n'+standard+'\n')}>{t('下载报告')}</a>
    </>}
    {result?.ok&&<>
      <strong>{result.title}</strong>
      <div className="sub">{t('{shots} 个分镜 · {boards} 个画布 · {files} 份素材',{shots:result.shots,boards:result.boards,files:result.files})}</div>
      <button className="btn primary" disabled={busy} onClick={confirm}>{t('导入为新项目')}</button>
    </>}
    <button className="btn" disabled={busy} onClick={()=>input.current?.click()}><Icon name="upload" size={16}/>
      {busy?t('处理中…'):result?t('重新选择'):t('导入项目交接包')}</button>
    {importing&&!busy&&<button className="btn" onClick={()=>{setResult(undefined);setError('');toggle(false);}}>{t('返回')}</button>}
  </div>;
}
