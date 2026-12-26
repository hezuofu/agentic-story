/** 前端数据契约：与 mock 种子、API 适配层和视图共用。 */

export interface Project {
  id: string;
  name: string;
  kind: string;
  status: string;
  episodes: number;
  ratio: string;
  style: string;
  updated: string;
  progress: number;
  featured: boolean;
  seed: string;
  /** 项目级生成模型覆盖；null = 跟随系统配置（一次生成只请求一个模型，按类型区分） */
}

export interface ActiveProject extends Project {
  storyType: string;
  audience: string;
  synopsis: string;
  outline: string;
  scriptCompleted: boolean;
  needsUpdate: boolean;
  scriptRevision: string;
  configBaseline: string;
}

export interface Episode {
  id: string;
  number: number;
  title: string;
  characters: number;
  scenes: number;
  status: string;
  shots: number;
  adopted: boolean;
  synopsis: string;
}

export interface Scene {
  code: string;
  title: string;
  characters: string;
  text: string;
}

export interface Revision {
  id: string;
  label: string;
  state: string;
  time: string;
  text: string;
}

export interface Entity {
  id: string;
  kind: string;
  name: string;
  desc: string;
  variants: number;
  adopted: number;
  variantsList: string[];
  affectedShots: number;
  usedBy: string;
}

export interface Take {
  id: string;
  name: string;
  model: string;
  params: string;
  adopted: boolean;
}

export type TakeKind = 'image' | 'video' | 'audio';

export interface Shot {
  index: number;
  title: string;
  seconds: number;
  framing: string;
  description: string;
  prompt: string;
  entities: string[];
  takes: Record<TakeKind, Take[]>;
  needsUpdate?: boolean;
  /** F13-09：镜头所属分镜修订 ID，用于画布绑定引用 shot:<board>:<index> */
  board?: string;
}

export interface TaskItem {
  id: string;
  label: string;
  episode: number;
  shot: number;
  status: string;
  percent: number;
  time: string;
  model: string;
}

export interface Skill {
  id: string;
  name: string;
  category: string;
  desc: string;
  tag: string;
  featured: boolean;
  favorite?: boolean;
}

export interface Book {
  id: string;
  title: string;
  author: string;
  chapters: number;
  words: string;
  progress: string;
  locked: boolean;
}

export interface Chapter {
  number: number;
  title: string;
  words: number;
  status: string;
  evidence: number;
  content?: string;
}

export interface ExportItem {
  id: string;
  episode: number;
  epId?: string;
  title: string;
  width: number;
  height: number;
  time: string;
  version: string;
}

export interface TeamMember {
  name: string;
  email: string;
  role: string;
  status: string;
}

export interface TemplateItem {
  id: string;
  name: string;
  desc: string;
  uses: number;
  tag: string;
}

export interface ShowWork {
  id: string;
  tab: string;
  title: string;
  seed: string;
  h: number;
  span?: number;
  synopsis?: string;
  status?: string;
  created_at?: string;
}

export interface PromptLibraryItem {
  name: string;
  text: string;
}

export interface SavedDraft {
  base: string;
  time: string;
}

export interface BoardNode {
  id: string;
  x: number;
  y: number;
  w: number;
  kind: string;
  label: string;
  title: string;
  dot: string;
  img?: string;
  body?: string;
  dur?: string;
  status?: string;
  model?: string;
  /** F13-09 双轨回流：结构化来源引用（entity:<id> | shot:<board>:<index>） */
  bind?: string;
  /** F13-09 双轨回流：画布结果采纳回项目的目标引用 */
  adopt?: string;
}

export type BoardEdge = [string, string];

/** LIVE 快照：服务端只读端点的原始返回，字段由服务端契约决定。 */
export interface LiveState {
  [key: string]: any;
}

export interface MockData {
  art: (seed: string, variant?: string) => string;
  icon: (name: string) => string;
  entityKinds: Record<string, string>;
  projects: Project[];
  activeProject: ActiveProject;
  episodes: Episode[];
  scriptScenes: Scene[];
  revisions: Revision[];
  entities: Entity[];
  shots: Shot[];
  tasks: TaskItem[];
  skillCategories: string[];
  skills: Skill[];
  books: Book[];
  chapters: Chapter[];
  exports: ExportItem[];
  team: TeamMember[];
  templates: TemplateItem[];
  showWorks: ShowWork[];
  credits: number;
}

export interface AppState {
  route: string;
  projectId: string;
  stage: string;
  assetCategory: string;
  globalAssetCategory: string;
  episodeId: string;
  skillCategory: string;
  skillScope?: string;
  autoSync: boolean;
  bulkMode?: boolean;
  bulkSelection?: string[];
  shuffleSeed?: number;
  creditStoreTab: string;
  homeMode: string;
  showTab: string;
  pasteMode: boolean;
  projectTab: string;
  composerMode: string;
  theme: string;
  showStudioRight: boolean;
  taskDrawerOpen: boolean;
  live: LiveState;
  quoteBatches?: Record<string, string>;
  quoteScope?: string;
  quoteCount?: number;
  savedDrafts?: SavedDraft[];
  localUpdates?: number[];
  promptBlocks?: string[];
  promptMention?: string;
  promptShot?: number;
  promptLibrary?: PromptLibraryItem[];
  promptVersions?: string[];
  skillReviews?: Record<string, string>;
  entityLocks?: Record<string, boolean>;
  voiceSlots?: Record<string, string | null>;
  remixCount?: number;
  styleWall?: string;
  agentStep?: number;
  watermarkExport?: boolean;
  autoSyncAll?: boolean;
  conflictResolved?: boolean;
  bibleTab?: string;
  bibleItem?: string | null;
  inspirationSort?: string;
  inspirationCat?: string;
  showMedia?: string;
  showHotCat?: string;
  playletTab?: string;
  sdAssetCat?: string;
  uploadedScript?: string;
  subTab?: string;
  upgradeCycle?: string;
  boardNodes?: BoardNode[];
  boardEdges?: BoardEdge[];
  boardSelection?: string | null;
  canvasNodes?: Array<{ x: number; y: number; title: string }>;
}

export interface ApiResult<T = any> {
  ok: boolean;
  status: number;
  data: T;
}

export interface ModalSpec {
  title: string;
  body: string;
  footer: string;
  wide?: boolean;
}
