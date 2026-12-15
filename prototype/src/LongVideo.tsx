import { t } from './i18n';
import { longFor, type Quote, type Features, type Options } from '../shared/longVideo';
import './longVideo.css';

export function usageLabel(q:Quote) {
  return [q.videos?t('≤ {n} 次视频',{n:q.videos}):'',q.retakes?(q.retakes===q.videos?t('含补拍'):t('含补拍 ≤ {n} 次',{n:q.retakes})):'',
    q.images?t('≤ {n} 张图',{n:q.images}):'',q.videos?t('每段 ≤ {n} 秒',{n:q.maxClipSeconds}):'',
    q.fee?t('费用 {fee}',{fee:q.fee}):t('费用未知')].filter(Boolean).join(' · ');
}

export function LongSwitch({seconds,enabled,change}:{seconds?:number|null;enabled?:boolean;change:(v:boolean)=>void}) {
  const active=longFor(seconds,enabled);
  return <button type="button" className="lv-toggle" role="switch" disabled={seconds!=null}
    data-agent-action="longVideo" data-reason={active?'fixed_long':seconds!=null&&seconds>0&&seconds<=10?'fixed_short':'invalid_duration'}
    title={t('超过 10 秒自动开启，最长 30 秒')} aria-checked={active}
    onClick={()=>change(!active)}>{t('智能长视频')}<i aria-hidden="true"/></button>;
}

/** 长视频的布尔选项一律用这枚硬件开关（视觉规格 HardwareSwitch），分镜、画布与侧栏共用同一名称 */
export function OptionSwitch({label,on,change,disabled}:{label:string;on:boolean;change:(v:boolean)=>void;disabled?:boolean}) {
  return <button type="button" className="lv-toggle" role="switch" aria-checked={on} disabled={disabled}
    onClick={()=>change(!on)}>{t(label)}<i aria-hidden="true"/></button>;
}

export function LongVideo({value,change,features}:{features?:Features;value:Options;change:(v:Options)=>void}) {
  const continuous=value.mode==='long-take';
  return <div className="lv">
      <b>{t('智能长视频 · 选择拍摄方式')}</b>
      <div className="lv-modes" role="radiogroup" aria-label={t('拍摄方式')}>{(['long-take','director'] as const).map(mode=>
        <label key={mode}><input type="radio" name="shoot-mode" disabled={features?.[mode]===false} checked={mode===value.mode}
          onChange={()=>change({...value,mode,allowAmbientGain:false})}/>
          {t(mode==='long-take'?'一镜到底':'智能导演')}{features?.[mode]===false&&t('（不可用）')}</label>)}</div>
      <p>{t(!value.mode?'请选择一种拍摄方式。':continuous?'保持同一视点，按动作衔接前后段。':'根据剧情安排镜头、机位和切点。')}</p>
      <OptionSwitch label="增强视觉一致性" on={value.enhanceConsistency} change={v=>change({...value,enhanceConsistency:v})}/>
      <OptionSwitch label="自动审片优化" on={value.autoOptimize} change={v=>change({...value,autoOptimize:v,allowAmbientGain:false})}/>
      <details><summary>{t('关键动作与素材权限')}</summary>
        <textarea className="textarea" aria-label={t('必看事件')} rows={2} placeholder={t('必须出现的动作，每行一项')} value={value.events} onChange={e=>change({...value,events:e.target.value})}/>
        <OptionSwitch label="可从本任务选帧作参考" on={value.allowGeneratedFrames} change={v=>change({...value,allowGeneratedFrames:v})}/>
        {continuous&&value.autoOptimize&&<OptionSwitch label="允许微调原环境音量" on={value.allowAmbientGain} change={v=>change({...value,allowAmbientGain:v})}/>}
      </details>
  </div>;
}
