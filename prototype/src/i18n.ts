// 界面语言：中文为源文案，英文表按中文原文查找。存储值、内置类型名和用户内容保持原文，只在显示时翻译。
import { EN } from '../shared/i18n-en';

export type Lang = 'zh' | 'en';

// 跟随用户的系统/浏览器语言：中文环境用中文，其余用英文。界面内不放切换按钮（见 HANDOFF「产品文案」）。
function detect(): Lang {
  const langs = typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language];
  return !langs.length || langs.some(l => /^zh\b/i.test(l || '')) ? 'zh' : 'en';
}

const lang: Lang = detect();
if (typeof document !== 'undefined') document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';

export const getLang = () => lang;
export const locale = () => (lang === 'en' ? 'en-US' : 'zh-CN');

const fill = (s: string, vars?: Record<string, string | number>) =>
  vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;

/** 翻译一条界面文案。{name} 为占位符；英文缺词时退回中文原文。 */
export function t(zh: string, vars?: Record<string, string | number>) {
  if (lang !== 'en') return fill(zh, vars);
  if (EN[zh] !== undefined) return fill(EN[zh], vars);
  // 服务端报错常是「固定前缀：细节」，前缀有英文时只翻前缀
  const cut = zh.indexOf('：');
  if (cut > 0 && EN[zh.slice(0, cut + 1)] !== undefined) return EN[zh.slice(0, cut + 1)] + zh.slice(cut + 1);
  return fill(zh, vars);
}

/** 带数量的文案。英文值用「单数|复数」，按 n 选择；中文不区分。 */
export function tn(zh: string, n: number, vars?: Record<string, string | number>) {
  const v = { n, ...vars };
  if (lang !== 'en') return fill(zh, v);
  const forms = (EN[zh] ?? zh).split('|');
  return fill(forms.length > 1 && n !== 1 ? forms[1] : forms[0], v);
}


/** 「 · 」连接的短标签逐段翻译，例如「分镜 · 镜 02」「图片 3」。只翻译表里有的词，用户起的名字原样保留。 */
export function tParts(s: string) {
  if (lang !== 'en') return s;
  return s.split(' · ').map(function part(p: string): string {
    const copy = p.match(/^(.+) 副本$/);
    if (copy) return part(copy[1]) + ' (' + t('副本') + ')';
    const numbered = p.match(/^(\S+?) ?(\d+)$/);
    return numbered && EN[numbered[1]] ? t(numbered[1]) + ' ' + numbered[2] : t(p);
  }).join(' · ');
}

// Only translate tokens attached to this prompt. The model and stored drafts use the same IDs in both locales.
type ReferenceTag = {mention?:string};
export function tMention(tag:string) {
  return lang==='en' ? tag.replace(/^@图片/, '@Image').replace(/^@视频/, '@Video') : tag;
}

export function displayPrompt(text:string,refs:ReferenceTag[]) {
  if(lang!=='en'||!text.includes('@'))return text;
  return text.replace(/@(?:图片|视频)\d+/g,tag=>refs.some(r=>r.mention===tag)?tMention(tag):tag);
}

export function storedPrompt(text:string,refs:ReferenceTag[]) {
  if(lang!=='en'||!text.includes('@'))return text;
  return text.replace(/@(?:Image|Video)\d+/g,tag=>refs.find(r=>r.mention&&tMention(r.mention)===tag)?.mention??tag);
}
