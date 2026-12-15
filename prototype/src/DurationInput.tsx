import { t, tn } from './i18n';
import { useState } from 'react';
import { Icon } from './ui';
import { maxSeconds } from '../shared/longVideo';

export function VideoDuration({value,onChange,label}:{
  value?:number|null; onChange:(seconds:number|null)=>void; label:string
}) {
  const [typing,setTyping]=useState<string|null>(null);
  function step(delta:number){
    const next=Math.min(maxSeconds,(value??0)+delta);
    setTyping(null);
    onChange(next>0?next:null);
  }
  return <div className="video-duration">
    <input className="plain duration" inputMode="decimal" role="spinbutton" aria-label={label}
      aria-valuemin={0} aria-valuemax={maxSeconds} aria-valuenow={value??0} aria-valuetext={value==null?t('自动'):tn('{n} 秒',value)}
      placeholder={t('自动')} data-field="duration" value={typing??value??''}
      onKeyDown={e=>{
        if(e.key==='ArrowUp'||e.key==='ArrowDown'){
          e.preventDefault();
          step(e.key==='ArrowUp'?1:-1);
        }
      }}
      onBlur={()=>setTyping(null)} onChange={e=>{
        const raw=e.target.value.replace(/[,，。]/g,'.');
        if(!/^\d*\.?\d*$/.test(raw))return;
        const seconds=Math.min(maxSeconds,Number(raw));
        setTyping(Number(raw)>maxSeconds?String(maxSeconds):raw);
        if(raw!=='.')onChange(raw===''?null:seconds);
      }}/>
    <span className="duration-unit">{t('秒')}</span>
    <div>
      <button type="button" aria-label={t('增加一秒')} disabled={(value??0)>=maxSeconds} onClick={()=>step(1)}><Icon name="up" size={16}/></button>
      <button type="button" aria-label={t('减少一秒')} disabled={value==null} onClick={()=>step(-1)}><Icon name="down" size={16}/></button>
    </div>
  </div>;
}

// 输入中保留小数点和尾零，持久化时仍使用秒数。
export function DurationInput({ value, onChange, label, full = false, placeholder = '秒' }: {
  value?: number | null; onChange: (seconds: number | null) => void; label: string; full?: boolean; placeholder?: string;
}) {
  const [typing, setTyping] = useState<string | null>(null);
  return <input className={full ? 'input' : 'plain muted duration'} type="text" inputMode="decimal" aria-label={label}
    placeholder={t(placeholder)} data-field="duration" value={typing ?? value ?? ''}
    onBlur={() => setTyping(null)} onChange={e => {
      const raw = e.target.value.replace(/[,，。]/g, '.');
      if (!/^\d*\.?\d*$/.test(raw)) return;
      setTyping(raw);
      if (raw !== '.' && Number.isFinite(Number(raw))) onChange(raw === '' ? null : Number(raw));
    }} />;
}
