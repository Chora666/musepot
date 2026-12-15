export const EXT: Record<string, string> = {
  'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif', 'image/svg+xml': '.svg',
  'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov', 'audio/webm': '.webm', 'audio/mp4': '.m4a', 'audio/mpeg': '.mp3', 'audio/wav': '.wav',
};

export const IDEA_CATEGORIES = ['故事概念', '脑洞', '画面', '台词', '角色', '场景', '道具', '反转', '笑点', '声音', '音乐', '视觉', '情绪', '梦境', '观察', '其他'];
/** 自定义类型可选的低饱和配色（存 key，前端映射到 CSS 变量） */
export const CATEGORY_COLORS: [string, string][] = [['gray', '灰'], ['sage', '鼠尾草绿'], ['amber', '琥珀'], ['blue', '雾蓝'], ['violet', '淡紫']];
export const IDEA_STATUSES = ['未整理', '待发展', '已关联', '已使用', '已归档'];
export const PROJECT_TYPES = ['创意短视频', 'AI短剧', '系列节目', '独立短片', '电影剧本', '故事', '实验影像', '其他'];
export const PROJECT_STAGES = ['概念', '发展', '大纲', '初稿', '修改', '定稿', '归档'];
export const ASSET_KINDS: [string, string][] = [['character', '角色'], ['world', '世界观'], ['scene', '场景'], ['sound', '声音'], ['prop', '道具'], ['reference', '参考']];
export const BIBLE_SECTIONS: [string, string][] = [
  ['character', '角色'], ['relationship', '关系'], ['world', '世界观'], ['org', '组织'], ['scene', '场景'], ['prop', '道具'], ['costume', '服装'],
  ['visual_spec', '视觉规范'], ['sound_spec', '声音规范'], ['opening_line', '固定开场台词'], ['rule', '规则'],
];
export const SCRIPT_KINDS: [string, string][] = [
  ['scene', '场景标题'], ['action', '动作'], ['character', '角色'], ['dialogue', '对白'], ['narration', '旁白'], ['vo', '画外音'],
  ['sfx', '音效'], ['music', '音乐'], ['transition', '转场'], ['note', '备注'],
];
export const GEN_MODES: [string, string, string][] = [
  // [mode, 名称, 输出类型]
  ['t2v', '文生视频', 'video'], ['omni_ref', '全能参考', 'video'], ['t2i', '文生图', 'image'],
  ['ref2i', '参考生图', 'image'], ['whitebox_video', '白模机位视频', 'video'], ['whitebox_points', '白模点位图', 'image'],
];
export const SHOT_SIZES = ['大远景', '远景', '全景', '中景', '近景', '特写', '大特写'];
export const OVERVIEW_FIELDS: [string, string][] = [
  ['logline', '一句话'], ['core', '核心创意'], ['intent', '创作意图'], ['theme', '主题'], ['genre', '类型'], ['mood', '情绪'],
  ['visual', '视觉风格'], ['sound', '声音风格'], ['duration', '时长'], ['references', '参考'],
];
export const CAPTURE_PROMPTS = [
  '刚才哪个画面让你停了一下？', '一句你今天听到的怪话', '如果这个角色撒了个谎……', '某个声音让你想到了什么？',
  '今天最荒诞的一秒', '一个反转：本以为……其实……', '把一个情绪变成一个场景', '梦里留下的一个碎片',
];
