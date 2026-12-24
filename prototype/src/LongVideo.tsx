import { t } from './i18n';
import { type Quote } from '../shared/longVideo';
import './longVideo.css';

export function usageLabel(q:Quote) {
  return [q.videos?t('≤ {n} 次视频',{n:q.videos}):'',q.retakes?(q.retakes===q.videos?t('含补拍'):t('含补拍 ≤ {n} 次',{n:q.retakes})):'',
    q.images?t('≤ {n} 张图',{n:q.images}):'',q.videos?t('每段 ≤ {n} 秒',{n:q.maxClipSeconds}):'',
    q.fee?t('费用 {fee}',{fee:q.fee}):t('费用未知')].filter(Boolean).join(' · ');
}
