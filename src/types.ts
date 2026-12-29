export type ModuleId =
  | "gpu-cuda"
  | "perf-memory"
  | "distributed"
  | "inference"
  | "compression"
  | "platform"
  | "data-network"
  | "system-design";

export type Difficulty = "基础" | "进阶" | "高频";
export type SourceType = "面经题库" | "系统设计" | "官方文档" | "经典论文";
export type SourceLanguage = "中文" | "英文" | "中英";

export interface KnowledgeModule {
  id: ModuleId;
  index: string;
  title: string;
  en: string;
  summary: string;
  accent: string;
  time: string;
  signal: number;
  mustKnow: string[];
  mentalModel: string;
  interviewAngle: string;
}

export interface Question {
  id: string;
  module: ModuleId;
  title: string;
  difficulty: Difficulty;
  frequency: number;
  minutes: number;
  tags: string[];
  answer: string;
  points: string[];
  followUp: string;
  pitfall: string;
  formula?: string;
  sourceIds: string[];
}

export interface RoadmapReading {
  heading: string;
  body: string;
  bullets?: string[];
}

export interface RoadmapTable {
  title: string;
  headers: [string, string, string];
  rows: Array<[string, string, string]>;
}

export interface RoadmapChapter {
  id: string;
  index: string;
  title: string;
  minutes: number;
  level: "基础" | "核心" | "高频" | "进阶";
  summary: string;
  readings: RoadmapReading[];
  formula?: {
    label: string;
    expression: string;
    note: string;
  };
  table?: RoadmapTable;
  interview: {
    question: string;
    answer: string;
  };
  pitfall: string;
  takeaway: string;
  sourceIds: string[];
}

export interface RoadmapWeek {
  id: string;
  week: string;
  title: string;
  subtitle: string;
  theme: string;
  outcome: string;
  chapters: RoadmapChapter[];
}

export interface CompanyProfile {
  id: string;
  name: string;
  group: string;
  reports: string;
  signal: number;
  style: string;
  focus: string[];
  questions: string[];
  prep: string;
  accent: string;
}

export interface RoleTrack {
  id: string;
  name: string;
  en: string;
  fit: string;
  core: string[];
  proof: string;
  risk: string;
}

export interface SourceItem {
  id: string;
  title: string;
  publisher: string;
  url: string;
  type: SourceType;
  language: SourceLanguage;
  tags: string[];
  note: string;
  use: string;
  verified: string;
}

export interface ProgressState {
  mastered: string[];
  bookmarks: string[];
  roadmap: string[];
}
