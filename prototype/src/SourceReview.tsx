import { t, tParts } from './i18n';
import { useState } from 'react';
import type { CanvasNode, SourceFields } from '../shared/model';
import { api, invalidate, q } from './api';
import { flushAll } from './drafts';
import { Sheet } from './ui';
import { toast } from './ui-store';

type Field = keyof SourceFields;
const labels = { plan:'生成设置与初始参考', title: '节点名', text: '正文', prompt: '提示词', duration: '时长（秒）' };
const fields = (source: SourceFields) => Object.keys(source) as Field[];
function current(n:CanvasNode,k:Field) {
  if(k==='plan')return {mode:n.data.shotMode??'原设置',aspect:n.data.params?.aspect??'16:9',video:!['t2i','ref2i'].includes(n.data.mode??''),refs:n.data.refs??[]};
  return k==='title'?n.title:k==='duration'?n.data.params?.duration??null:n.data[k];
}
function value(field:SourceFields[Field]) {
  if(!field||typeof field!=='object')return field??t('（空）');
  return [t(field.video?'视频':'图片'),field.aspect,t(field.mode??'原设置'),...field.refs.map(r=>(r.shot||r.sourceId?tParts(r.name):r.name)+' '+tParts(r.use))].join(' · ');
}
const differs=(n:CanvasNode,s:Partial<SourceFields>,k:Field)=>k==='plan'?
  JSON.stringify(current(n,k))!==JSON.stringify(s[k]):current(n,k)!==s[k];
export function pendingSource(n: CanvasNode, source?: SourceFields | null) {
  return source && fields(source).some(k => JSON.stringify(source[k])!==JSON.stringify(n.source_snapshot?.[k]) && differs(n,source,k));
}

export function SourceReview({ node, source }: { node: CanvasNode; source?: SourceFields | null }) {
  // 用户看到的两个版本在对比期间保持不变，提交时服务端再次核对。
  const [preview, setPreview] = useState<{ node: CanvasNode; source: SourceFields }>();
  const [selected, setSelected] = useState<Field[]>([]);
  const [busy, setBusy] = useState(false);
  const label = ({ shot: '分镜', outline: '大纲', idea: '灵感', project: '项目概览' } as Record<string, string>)[node.origin_key?.split(':')[0] ?? ''];
  if (!label || node.origin_key?.includes(':img:')) return null;
  const url = '/api/canvas/' + node.canvas_id + '/sources';
  const refresh = () => invalidate(url, q('canvas_nodes', { canvas_id: node.canvas_id }));
  const changed = source && fields(source).some(k => differs(node,source,k));
  async function apply() {
    if (!preview || busy) return;
    setBusy(true);
    try {
      if (!await flushAll()) return;
      const { node: n, source } = preview;
      await api('/api/canvas/' + n.id + '/sync', { body: { selected, source, title: n.title, data: n.data, snapshot: n.source_snapshot } });
      toast(selected.length ? '已更新所选字段' : '已保留画布内容');
      setPreview(undefined);
      refresh();
    } catch (e) {
      toast((e as Error).message, 'err');
      setPreview(undefined);
      refresh();
    } finally { setBusy(false); }
  }
  return <>
    <div className="between">
      <span className="sub">{t(label)} · {t(source === null ? '源稿已移除' : !source ? '等待检查' : pendingSource(node, source) ? '源稿有更新' : changed ? '画布有改动' : '已同步')}</span>
      <div className="row">
        {source && changed && <button className="btn line" onClick={() => {
          setPreview({ node, source });
          setSelected(fields(source).filter(k => differs(node,source,k) && node.source_snapshot && k in node.source_snapshot && current(node, k) === node.source_snapshot[k]));
        }}>{t('对比源稿')}</button>}
        <button className="btn" onClick={refresh}>{t('刷新')}</button>
      </div>
    </div>
    {preview && <Sheet open onClose={() => !busy && setPreview(undefined)}>
      <h2 className="h2">{t('从{source}更新', { source: t(label) })}</h2>
      {fields(preview.source).filter(k => differs(preview.node,preview.source,k)).map(k =>
        <div className="cand source-diff" key={k}>
          <label className="row"><input type="checkbox" checked={selected.includes(k)}
            onChange={e => setSelected(e.target.checked ? [...selected, k] : selected.filter(x => x !== k))} />{t('采用源稿{field}', { field: t(labels[k]) })}</label>
          <div className="draft-text"><span className="sub">{t('画布')}</span><span>{value(current(preview.node,k))}</span></div>
          <div className="draft-text"><span className="sub">{t('源稿')}</span><span>{value(preview.source[k])}</span></div>
        </div>)}
      <div className="row">
        <button className="btn primary" disabled={busy} onClick={apply}>{t(selected.length ? '应用所选更新' : '保留画布版本')}</button>
        <button className="btn" disabled={busy} onClick={() => setPreview(undefined)}>{t('取消')}</button>
      </div>
    </Sheet>}
  </>;
}
