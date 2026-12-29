import {
  ArrowRight,
  BookOpen,
  Command,
  GraduationCap,
  Network,
  RotateCcw,
  Search,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { MODULES } from "../data/curriculum";
import { QUESTIONS } from "../data/questions";
import { SOURCES } from "../data/sources";
import type {
  KnowledgeModule,
  ModuleId,
  ProgressState,
  Question,
  SourceItem,
} from "../types";
import { NAV_ITEMS } from "./HeaderHero";

const MODULE_MAP = Object.fromEntries(
  MODULES.map((module) => [module.id, module]),
) as Record<ModuleId, KnowledgeModule>;

interface FooterProps {
  onNavigate: (id: string) => void;
  onReset: () => void;
  completedQuestions: number;
  completedRoadmap: number;
}

export function Footer({
  onNavigate,
  onReset,
  completedQuestions,
  completedRoadmap,
}: FooterProps) {
  return (
    <footer className="site-footer">
      <div className="footer-main">
        <div className="footer-brand">
          <span className="brand-mark brand-mark--footer" aria-hidden="true">
            <span>IA</span>
            <i />
          </span>
          <div>
            <strong>AI INFRA ATLAS</strong>
            <p>把分散的信息，整理成可以持续复用的学习系统。</p>
          </div>
        </div>
        <div className="footer-nav">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="footer-progress">
          <div>
            <span>本地学习记录</span>
            <strong>
              {completedQuestions} 题 · {completedRoadmap} 章节
            </strong>
          </div>
          <button type="button" onClick={onReset}>
            <RotateCcw size={15} />
            重置进度
          </button>
        </div>
      </div>
      <div className="footer-bottom">
        <span>© 2026 GJWu-zyx · Open learning notes</span>
        <span>静态站点 · 无账号 · 数据只保存在当前浏览器</span>
      </div>
    </footer>
  );
}

type PaletteKind = "question" | "module" | "source";

interface PaletteResult {
  id: string;
  kind: PaletteKind;
  title: string;
  subtitle: string;
  meta: string;
  score: number;
  action: () => void;
}

interface CommandPaletteProps {
  progress: ProgressState;
  onClose: () => void;
  onSelectQuestion: (question: Question) => void;
  onSelectModule: (id: ModuleId) => void;
  onSelectSource: (source: SourceItem) => void;
}

export function CommandPalette({
  progress,
  onClose,
  onSelectQuestion,
  onSelectModule,
  onSelectSource,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    document.body.classList.add("palette-open");
    return () => document.body.classList.remove("palette-open");
  }, []);

  const results = useMemo<PaletteResult[]>(() => {
    const keyword = query.trim().toLowerCase();
    const questionResults = QUESTIONS.map((question) => ({
      id: `q:${question.id}`,
      kind: "question" as const,
      title: question.title,
      subtitle: `${MODULE_MAP[question.module].title} · ${question.tags
        .slice(0, 2)
        .join(" / ")}`,
      meta: progress.mastered.includes(question.id) ? "已掌握" : "题目",
      score:
        (question.title.toLowerCase().includes(keyword) ? 4 : 0) +
        (question.tags.join(" ").toLowerCase().includes(keyword) ? 2 : 0) +
        question.frequency / 100,
      action: () => onSelectQuestion(question),
    }));
    const moduleResults = MODULES.map((module) => ({
      id: `m:${module.id}`,
      kind: "module" as const,
      title: module.title,
      subtitle: `${module.en} · ${module.summary}`,
      meta: "知识域",
      score:
        (module.title.toLowerCase().includes(keyword) ? 4 : 0) +
        module.signal / 100,
      action: () => onSelectModule(module.id),
    }));
    const sourceResults = SOURCES.map((source) => ({
      id: `s:${source.id}`,
      kind: "source" as const,
      title: source.title,
      subtitle: `${source.publisher} · ${source.tags.slice(0, 3).join(" / ")}`,
      meta: source.type,
      score:
        (source.title.toLowerCase().includes(keyword) ? 4 : 0) +
        (source.tags.join(" ").toLowerCase().includes(keyword) ? 2 : 0),
      action: () => onSelectSource(source),
    }));
    const all = [...questionResults, ...moduleResults, ...sourceResults];
    if (!keyword) {
      return all
        .sort((a, b) => b.score - a.score)
        .filter((item) => item.kind === "question")
        .slice(0, 7);
    }
    return all
      .filter(
        (item) =>
          item.title.toLowerCase().includes(keyword) ||
          item.subtitle.toLowerCase().includes(keyword) ||
          item.meta.toLowerCase().includes(keyword),
      )
      .sort((a, b) => b.score - a.score)
      .slice(0, 10);
  }, [
    onSelectModule,
    onSelectQuestion,
    onSelectSource,
    progress.mastered,
    query,
  ]);

  return (
    <div
      className="palette-backdrop"
      role="presentation"
      onMouseDown={onClose}
    >
      <div
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label="全站搜索"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="palette-search">
          <Search size={20} />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索题目、知识域或来源…"
          />
          <kbd>ESC</kbd>
        </div>
        <div className="palette-head">
          <span>{query ? `搜索结果 · ${results.length}` : "高频题目 · 从这里开始"}</span>
          <span>Enter / 点击打开</span>
        </div>
        <div className="palette-results">
          {results.map((item, index) => (
            <button key={item.id} type="button" onClick={item.action}>
              <span className="palette-index">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className={`palette-kind palette-kind--${item.kind}`}>
                {item.kind === "question" ? (
                  <GraduationCap size={16} />
                ) : item.kind === "module" ? (
                  <Network size={16} />
                ) : (
                  <BookOpen size={16} />
                )}
              </span>
              <span className="palette-copy">
                <strong>{item.title}</strong>
                <small>{item.subtitle}</small>
              </span>
              <span className="palette-meta">{item.meta}</span>
              <ArrowRight size={16} />
            </button>
          ))}
          {results.length === 0 && (
            <div className="palette-empty">
              <Search size={28} />
              <strong>没有找到匹配内容</strong>
              <p>试试“KV Cache”“FlashAttention”“Kubernetes”或“量化”。</p>
            </div>
          )}
        </div>
        <div className="palette-foot">
          <span>
            <Command size={14} /> K 打开搜索
          </span>
          <span>
            {QUESTIONS.length} 题 · {MODULES.length} 域 · {SOURCES.length} 来源
          </span>
        </div>
      </div>
    </div>
  );
}
