import { DirectionPicker } from './DirectionPicker';
import { useState } from 'react';
import { AiRows } from './AiRows';
import { appendStructured, openAi, type AiApply } from './ai';
import { api, q, useQuery } from './api';
import { flushAll } from './drafts';
import { getLang, t, tn } from './i18n';
import { ask, Icon, Sheet, Select, readLocal } from './ui';
import type { Asset, FileRow, Project, ScriptElement } from '../shared/model';
import { WritingRail, writingRef, type WritingRef } from './WritingRail';
import { editLabels, editTemplates, type EditTemplate } from '../shared/editing';
import type { TemplateTarget } from './TemplateButton';
import { creationTemplate, templateCatalog, templatePath, readBuiltin, templatePreview, templateGuidance, type CreationTemplate } from '../shared/creationTemplates';
import catalog from '../templates/index.json';
import './templates.css';

import template0 from '../templates/commercial/food.json';
import template1 from '../templates/commercial/product.json';
import template2 from '../templates/content/documentary.json';
import template3 from '../templates/content/explainer.json';
import template4 from '../templates/narrative/absurd-comedy.json';
import template5 from '../templates/narrative/emotional.json';
import template6 from '../templates/narrative/suspense.json';
import template7 from '../templates/narrative/twist.json';
import template8 from '../templates/visual/cinematic.json';
import template9 from '../templates/visual/music-video.json';
import template10 from '../templates/visual/one-take.json';
import template11 from '../templates/visual/transformation.json';
const files: Record<string,unknown> = {
  '../templates/commercial/food.json': template0,
  '../templates/commercial/product.json': template1,
  '../templates/content/documentary.json': template2,
  '../templates/content/explainer.json': template3,
  '../templates/narrative/absurd-comedy.json': template4,
  '../templates/narrative/emotional.json': template5,
  '../templates/narrative/suspense.json': template6,
  '../templates/narrative/twist.json': template7,
  '../templates/visual/cinematic.json': template8,
  '../templates/visual/music-video.json': template9,
  '../templates/visual/one-take.json': template10,
  '../templates/visual/transformation.json': template11,
};
const builtins = templateCatalog.parse(catalog).entries.filter(e => e.status === 'ready')
  .map(e => readBuiltin(e, files['../templates/' + templatePath(e)]));
const categories = { narrative: '剧情', visual: '视觉', commercial: '商业', content: '内容' };
const storage = 'musepot:creation-templates:v1';
const lang = getLang();

function personal() {
  const saved = readLocal<unknown>(storage, []);
  if (!Array.isArray(saved)) return [];
  return saved.flatMap(value => {
    const result = creationTemplate.safeParse(value);
    return result.success && result.data.id.startsWith('user-') ? [result.data] : [];
  });
}

const editHints:Record<EditTemplate,string>={
  still:'按镜序看分镜节奏', narrative:'跟随动作和人物反应', trailer:'制造悬念，保留谜底',
  rhythmic:'对齐动作和声音重拍', montage:'用画面呼应传递情绪', condensed:'删去重复，保留原意',
};

export default function TemplateLibrary({ onEdit, canvasEdit, projectId, scene, draft, assets, assetIds, close, onApply }: TemplateTarget & { close: () => void }) {
  const [mine, setMine] = useState(personal);
  const [selected, select] = useState<CreationTemplate>();
  const [pid, setPid] = useState(projectId ?? '');
  const [initial] = useState(draft ?? '');
  const [text, setText] = useState(initial);
  const [refs, setRefs] = useState<WritingRef[]|undefined>(assets);
  const library = useQuery<Asset[]>(assetIds?.length ? q('assets') : null);
  const media = useQuery<FileRow[]>(assetIds?.length ? q('files') : null);
  const pendingRefs = refs===undefined && !!assetIds?.length && (!library.data || !media.data);
  const refError = pendingRefs && (library.error || media.error);
  const references = refs ?? (assetIds ?? []).flatMap(id=>{
    const asset=library.data?.find(a=>a.id===id);
    if(!asset||!media.data)return [];
    const ref=writingRef(asset,media.data);
    return ref.image||asset.body?.trim()?[ref]:[];
  }).slice(0,12);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const projects = useQuery<Project[]>(projectId ? null : q('projects'));
  const preview = selected && templatePreview(selected, lang);
  const groups = [...Object.entries(categories).map(([key, title]) => ({
    title: t(title), templates: builtins.filter(x => x.category === key),
  })), { title: t('我的模板'), templates: mine }];

  const edits = onEdit && <section className="ct-edits">
    <div className="sub">{t('剪辑与预演')} · {t(canvasEdit?'新建剪辑节点':'填入对话')}</div>
    <div className="ct-grid">{editTemplates.map(key=>
      <button key={key} data-edit={key} onClick={()=>{ close(); onEdit(key); }}>
        <b>{t(editLabels[key])}</b>
        <span className="sub">{t(editHints[key])}</span>
      </button>)}</div>
  </section>;

  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setError(''); setBusy(true);
    try { await fn(); } catch (e) { setError(t((e as Error).message)); }
    finally { setBusy(false); }
  }
  async function loadScript() {
    if (!await flushAll()) throw Error('请先处理未保存的草稿');
    const rows = await api<ScriptElement[]>(q('script_elements', { project_id: pid }));
    const script = rows.sort((a,b) => a.sort - b.sort).map(r => r.text).filter(Boolean).join('\n');
    if (!script.trim()) throw Error('剧本为空');
    setText(script);
  }
  async function apply(r: AiApply) {
    await appendStructured(pid, r, scene);
    close(); onApply?.();
  }
  function write(stage: 'script' | 'shots') {
    if (!selected || !pid || !text.trim()) return;
    openAi({ projectId: pid, text, assets:references, onAssets:setRefs, action: stage, modes: ['copy'], structured: true, onApply: apply,
      template: { id:selected.id, title: selected.title[lang], guidance: JSON.stringify(templateGuidance(selected, lang, stage)) } });
  }
  function save(list: CreationTemplate[]) {
    try { localStorage.setItem(storage, JSON.stringify(list)); }
    catch { throw Error('保存失败'); }
    setMine(list);
  }
  async function install(file: File) {
    let template: CreationTemplate;
    try { template = creationTemplate.parse(JSON.parse(await file.text())); }
    catch { throw Error('模板文件无效'); }
    if (!template.id.startsWith('user-')) throw Error('请使用 user- 开头的模板编号');
    const current = personal();
    if (current.some(x => x.id === template.id)) throw Error('模板编号已存在');
    save([...current, template]); select(template);
  }
  const goBack = () => { select(undefined); setError(''); };
  return <Sheet wide open onClose={() => { if (!busy) close(); }}>
    <div className="between">
      <div className="row">
        {selected && <button className="icon-btn" disabled={busy} aria-label={t('返回')} onClick={goBack}><Icon name="back" /></button>}
        <strong className="h2">{selected?.title[lang] ?? t('创作模板')}</strong>
      </div>
      <button className="icon-btn" disabled={busy} onClick={close} aria-label={t('关闭')}><Icon name="close" /></button>
    </div>
    <fieldset className="ct-library" disabled={busy}>
      {(error || projects.error) && <div role="alert">{error || projects.error}</div>}
      {!selected && canvasEdit && edits}
      {!projectId && <Select label={t('选择项目')} value={pid} options={[[ '', t('选择项目') ],
        ...(projects.data ?? []).map(p => [p.id, p.title] as [string,string])]}
        onChange={v => { if (pid) { setText(initial); setRefs([]); } setPid(v); setError(''); }} />}
      {pid && <DirectionPicker key={pid} pid={pid} text={text} template={selected?.id}/>}
      {selected && preview ? <>
        <div className="muted">{selected.summary[lang]}</div>
        {refError && <div role="alert">{refError}</div>}
        <WritingRail value={references} onChange={setRefs}/>
        <textarea className="textarea" rows={4} aria-label={t('创作要求')} placeholder={t('写下想法或粘贴剧本')}
          value={text} onChange={e => setText(e.target.value)} />
        <div className="row wrap ct-tools">
          {!text && pid && <button className="btn line" onClick={() => run(loadScript)}><Icon name="folder" size={16}/>{t('载入剧本')}</button>}
          <div className="row ct-actions">
            <button className="btn line" disabled={pendingRefs || !pid || !text.trim()} onClick={() => write('script')}>{t('转剧本')}</button>
            <button className="btn primary" disabled={pendingRefs || !pid || !text.trim()} onClick={() => write('shots')}>{t('拆分镜')}</button>
          </div>
        </div>
        <details className="ct-section">
          <summary>{t('创作规则')}</summary>
          <ul>{[...Object.values(selected.rules), ...Object.values(selected.instructions), ...selected.checks].map((v,i) =>
            <li key={i}>{v[lang]}</li>)}</ul>
        </details>
        <details className="ct-section">
          <summary>{t('示例')} · {preview.premise}</summary>
          {(['script','shots'] as const).map(kind => <AiRows key={kind} kind={kind} saving={busy}
            initial={kind === 'script' ? preview.beats.flatMap(b => b.script) : preview.beats.flatMap(b => b.shots)}
            apply={pid ? items => run(() => apply({ kind, items })) : undefined} />)}
        </details>
        <div className="between">
          <a className="btn" download={selected.slug + '.json'}
            href={'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(selected, null, 2))}>{t('导出模板')}</a>
          {selected.id.startsWith('user-') && <button className="btn" onClick={() => run(async () => {
            if (await ask(t('移除此模板？'), t('移除模板'))) { save(personal().filter(x => x.id !== selected.id)); goBack(); }
          })}>{t('移除模板')}</button>}
        </div>
      </> : <>
        <div className="ct-groups">{groups.filter(g => g.templates.length).map(g => <section key={g.title}>
          <div className="sub">{g.title}</div>
          <div className="ct-grid">{g.templates.map(item => {
            const shots = item.beats.flatMap(b => b.shots);
            return <button key={item.id} onClick={() => { setError(''); select(item); }}>
              <b>{item.title[lang]}</b>
              <span className="sub">{item.example.aspect} · {tn('{n} 镜', shots.length)} · {shots.reduce((s,x) => s+x.duration,0)}s</span>
            </button>;
          })}</div>
        </section>)}{!canvasEdit&&edits}</div>
        <label className="btn ct-file">{t('导入模板')}
          <input type="file" accept=".json,application/json" aria-label={t('导入模板')} onChange={e => {
            const file = e.target.files?.[0]; e.target.value = '';
            if (file) void run(() => install(file));
          }} />
        </label>
      </>}
    </fieldset>
  </Sheet>;
}
