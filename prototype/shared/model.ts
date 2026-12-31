// 前后端共用行类型。服务端按 install/records.mjs 的列定义建表。
export type ColType = 'text' | 'int' | 'real' | 'json' | 'bool';

export type TableName = keyof RowMap;

interface Base { id: string; created_at: number; updated_at: number; deleted_at: number | null }

export interface Idea extends Base { text: string; title: string | null; category: string; status: string; pinned: boolean; tags: string[]; images: string[]; audio: string | null; scope_project_id: string | null }
/** 自定义灵感类型（内置 16 类不入表，见 shared/labels.ts） */
export interface IdeaCategory extends Base { name: string; color: string; sort: number }
export interface IdeaLink extends Base { a_id: string; b_id: string }
export interface ProjectIdea extends Base { project_id: string; idea_id: string; note: string | null }
export interface Series extends Base { title: string; logline: string | null }
export interface Overview { logline?: string; core?: string; intent?: string; theme?: string; genre?: string; mood?: string; visual?: string; sound?: string; duration?: string; references?: string }
export interface ResumePoint {
  label?:string; back?:string; editing?:boolean; composing?:boolean;
  tab: string; time: number; scene?: string; row?: string; field?: string; start?: number; end?: number;
  scroll?: number; focus?: boolean; canvas?: string; viewport?: Viewport; selected?: string[]; width?: number; height?: number;
}
export interface Project extends Base { direction?: import('./direction').Direction | null; series_id: string | null; title: string; type: string; stage: string; cover: string | null; overview: Overview; story: string; source_idea_id: string | null; last_opened_at: number | null; resume: ResumePoint | null }
export interface OutlineNode extends Base { project_id: string; sort: number; title: string; location: string; characters: string; event: string; emotion: string; function: string; duration: number | null; idea_ids: string[]; collapsed: boolean }
export interface ScriptElement extends Base { project_id: string; outline_id: string | null; sort: number; kind: string; text: string }
export interface Shot extends Base { title?: string; canvas_group?: {canvas_id:string; node_ids:string[]; output?:string} | null; studio?: import('./studio').Settings; chosen?: string | null; project_id: string; sort: number; duration: number | null; visual: string; shot_size: string; camera_move: string; action: string; dialogue: string; sound: string; music: string; transition: string; ai_prompt: string; note: string; sound_asset_ids: string[]; outline_id: string | null; review_token: string | null }
export interface BibleEntry extends Base { owner_type: 'series' | 'project'; owner_id: string; section: string; title: string; body: string; images: string[] }
export interface Asset extends Base { kind: string; title: string; body: string; tags: string[]; files: string[] }
export interface Viewport { x: number; y: number; zoom: number }
export interface Canvas extends Base { title: string; project_id: string | null; viewport: Viewport | null }
export interface WhiteboxPoint { id: string; label: string; kind: 'person' | 'camera' | 'prop'; x: number; y: number; angle: number }
export interface NodeData {
  edit?: import('./editing').EditRecord;
  editHistory?: import('./editing').EditRecord[];
  editDraft?: { template?:import('./editing').EditTemplate; prompt:string; duration:string; optimize:boolean };
  shotMode?:string;
  remixOf?:string;
  suggestedShot?:string;
  reference?: import('./studio').Ref;
  refs?: import('./studio').Ref[];
  text?: string; file?: string; mime?: string; prompt?: string; mode?: string; skipReferences?: boolean; autoLongVideo?: boolean; params?: { duration?: number; aspect?: string; count?: number };
  layout?: string; points?: WhiteboxPoint[]; taskId?: string; status?: string; error?: string; sourceTaskId?: string; requestedDuration?: number; origin?: string;
}
export type ShotPlan = Pick<import('./studio').Spec,'mode'|'aspect'|'video'|'refs'>;
export type SourceFields = { plan?:ShotPlan; title: string; text?: string; prompt?: string; duration?: number | null };
export interface CanvasNode extends Base { fileHash?:string; fileMissing?:boolean; canvas_id: string; type: 'text' | 'image' | 'video' | 'edit' | 'generate' | 'whitebox'; x: number; y: number; w: number; h: number; title: string; data: NodeData; origin_key: string | null; source_snapshot: Partial<SourceFields> | null }
export interface CanvasEdge extends Base { canvas_id: string; from_id: string; to_id: string; kind: 'ref' | 'first' | 'last'; ord: number; reference?: import('./studio').Ref }
export interface GenTask extends Base { canvas_id: string; node_id: string; mode: string; status: 'queued' | 'running' | 'succeeded' | 'failed'; input: GenInput; error: string | null; attempts: number; provider: string; result_node_ids: string[] }
export interface FileRow extends Base { name: string; mime: string; size: number; path: string; sha256?: string | null }

export interface Take extends Base {
  from_shot?:boolean;
  options?: import('./longVideo').Options;
  stage?: string;
  actual_seconds?:number|null;
  checkpoint?:{stage:string;at:number;artifacts:string[]};
  expected?:{seconds:number;targetFrames:number;fps:number;version:string;requiredEvents:string[]};
  delivery?: {seconds:number; frames:number; sha256:string; version:string; revision:string|number};
  fileHash?:string; fileMissing?:boolean;
  shot_id: string | null; node_id?: string; canvas_id?: string; output_id?: string;
  /** 侧栏 Muse 对话里确认的生成：来源回复的消息 id，用户点了才挂到画布卡上 */
  chat_id?: string | null;
  file: string; poster: string; spec: import('./studio').Spec; status: 'running' | 'done' | 'failed';
}
/** 引用快照：发送那一刻的卡或素材，之后原卡再改，Muse 看到的仍是这一版 */
export interface ChatRef {
  images?: number[];
  files?: { id: string; name: string; mime: string; media: string }[];
  kind: 'node' | 'resource' | 'upload'; id: string; version: number; at: number;
  attachment?: { size: number; sha256?: string; truncated?: boolean };
  title: string; type: string; canvas_id?: string; text?: string; file?: string; mime?: string; frames?: string[];
}
export interface ChatCandidate { label: string; text: string }
/** 侧栏模式：聊天，或长视频的两种拍摄方式（第 2 期）。服务端按它只拼共同规则加这一种模式 */
export type ChatMode = 'chat' | 'long-take' | 'director';
/** 回复里的生成提议：只是提议，确认卡确认后才派发。refs 是用户那条消息里引用的序号，只取有图片的 */
export interface ChatProposal {
  prompt: string; seconds: number | null; aspect: string; refs: number[];
  /** 保留旧分段提议。新提议恒为单次生成 */
  segments: number | null; long: boolean;
  state?: 'cancelled';
}
export interface Conversation extends Base { title: string; mode: ChatMode | null }
export interface ChatMessage extends Base {
  context?: import('./workspaceAgent').Context | null;
  conversation_id: string; role: 'user' | 'muse'; text: string; refs: ChatRef[];
  status: 'pending' | 'running' | 'done' | 'failed'; stage: string | null; task_id: string | null;
  request_id: string | null; reply_to: string | null; reply: {
    plan?: {kind:'text'|'replace'|'image'|'video'|'attach'; title:string; content:string; canvasId:string|null; projectId:string|null; aspect?:string; seconds?:number;
      media?:'image'|'video'; fileId?:string; fileIndex?:number; fileName?:string; assetId?:string|null; nodeId?:string|null};
    target?:import('./workspaceAgent').Target; preview?:import('./workspaceAgent').Preview; candidates: ChatCandidate[]; proposal?: ChatProposal; edit?: import('./editing').EditProposal; take?: string } | null;
  /** 候选序号 → 上画布后新建的节点 id（appliedNodeId），防止重复采用 */
  applied: Record<string, string>; error: string | null;
}
export interface RowMap {
  conversations: Conversation; messages: ChatMessage;
  takes: Take;
  idea_categories: IdeaCategory; ideas: Idea; idea_links: IdeaLink; project_ideas: ProjectIdea; series: Series; projects: Project; outline_nodes: OutlineNode;
  story_versions: Base & { project_id: string; story: string };
  script_elements: ScriptElement; shots: Shot; bible_entries: BibleEntry; assets: Asset; canvases: Canvas; canvas_nodes: CanvasNode;
  canvas_edges: CanvasEdge; gen_tasks: GenTask; files: FileRow;
}

/** 生成任务入参（发给生成后端的 JSON，详见 docs/generation-api.md） */
export interface GenReference { ref?:import('./studio').Ref; order: number; role: 'ref' | 'first' | 'last'; node_id: string; name: string; type: string; url: string | null; text: string | null }
export interface GenInput { pending?:string; userPrompt?:string; mode: string; prompt: string; params: NonNullable<NodeData['params']>; references: GenReference[]; whitebox?: { layout: string; points: WhiteboxPoint[] } }
