import { t, tn } from './i18n';
import { useState } from 'react';
import { SCRIPT_KINDS } from '../shared/labels';
import { AutoText, Select } from './ui';

type Item = Record<string, string | number>;
type Kind = 'outline' | 'shots' | 'script';
const titles = { outline: '大纲', shots: '分镜', script: '剧本' };
const fields = {
  outline: { title: '场景标题', location: '地点', characters: '人物', event: '事件', emotion: '情绪', function: '作用', duration: '时长（秒）' },
  shots: { visual: '画面', shot_size: '景别', camera_move: '运镜', dialogue: '台词', sound: '声音', music: '音乐', duration: '时长（秒）', ai_prompt: 'AI 提示词' },
  script: { kind: '元素类型', text: '内容' },
};

export function AiRows({ kind, initial, apply, saving }: {
  kind: Kind; initial: Item[]; apply?: (items: Item[]) => void; saving: boolean;
}) {
  const [rows, setRows] = useState(initial);
  const [checked, setChecked] = useState(initial.map(() => true));
  const selected = rows.filter((_, i) => checked[i]);
  const name = t(titles[kind]);
  const edit = (index: number, field: string, value: string) => {
    const next = { ...rows[index], [field]: value };
    if (field === 'duration') {
      if (value) next.duration = Number(value);
      else delete next.duration;
    }
    setRows(rows.map((item, i) => i === index ? next : item));
  };
  return <section className="ai-rows">
    <div className="between">
      <b>{name} · {apply ? t('已选') + ' ' + selected.length + ' / ' : ''}{rows.length}</b>
      {apply && <button className="btn" onClick={() => setChecked(rows.map(() => selected.length !== rows.length))}>
        {t(selected.length === rows.length ? '全不选' : '全选')}
      </button>}
    </div>
    {rows.map((row, i) => <div key={i} className="ai-choice">
      {apply && <label><input type="checkbox" aria-label={t('选择 {name} {n}', { name, n: i + 1 })} checked={checked[i]}
        onChange={e => setChecked(checked.map((v, j) => i === j ? e.target.checked : v))} /></label>}
      <details className="grow">
        <summary>{i + 1} · {row.title || row.visual || row.text || t('未命名')}</summary>
        {Object.entries(fields[kind]).map(([key, label]) => <div key={key} className="field">
          <div className="label">{t(label)}</div>
          {key === 'kind' ? <Select label={t(label)} options={SCRIPT_KINDS} value={String(row[key])} onChange={v => edit(i, key, v)} /> :
            key === 'duration' ? <input className="input" type="number" step="any" min="0" inputMode="decimal" aria-label={t(label)}
              value={row[key] ?? ''} onChange={e => edit(i, key, e.target.value)} /> :
              <AutoText className="textarea" aria-label={t(label)} value={row[key] ?? ''} onChange={e => edit(i, key, e.target.value)} />}
        </div>)}
      </details>
    </div>)}
    {apply && <div className="row wrap">
      <button className="btn primary" disabled={!selected.length || saving} onClick={() => apply(selected)}>{t('追加到{name}', { name })}</button>
      <span className="muted">{tn('仅追加已选的 {n} 条', selected.length)}</span>
    </div>}
  </section>;
}
