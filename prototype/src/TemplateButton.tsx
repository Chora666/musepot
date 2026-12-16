import { lazy, Suspense, useState } from 'react';
import { Icon } from './ui';
import { t } from './i18n';
import type { WritingRef } from './WritingRail';

const Library = lazy(() => import('./TemplateLibrary'));
export type TemplateTarget = { onEdit?: (template:import('../shared/editing').EditTemplate)=>void; canvasEdit?:boolean; projectId?: string; scene?: string; draft?: string | (()=>string); assets?: WritingRef[]; assetIds?: string[]; onApply?: () => void };

export function TemplateButton({ compact, ...target }: TemplateTarget & { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    <button className={compact ? 'icon-btn' : 'btn line'} aria-label={t('创作模板')}
      data-tip={compact ? t('创作模板') : undefined} onClick={() => setOpen(true)}>
      <Icon name="grid" size={16} />{!compact && t('模板')}
    </button>
    {open && <Suspense fallback={<span className="spinner" />}><Library {...target} close={() => setOpen(false)} /></Suspense>}
  </>;
}
