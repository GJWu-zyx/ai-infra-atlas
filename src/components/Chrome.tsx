import {
  ArrowRight,
  BookOpen,
  Command,
  GraduationCap,
  Library,
  Network,
  RotateCcw,
  Search,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { MODULES } from "../data/curriculum";
import { QUESTIONS } from "../data/questions";
import { ROADMAP } from "../data/roadmap";
import { SOURCES } from "../data/sources";
import {
  buildSearchIndex,
  searchEntries,
  type SearchKind,
} from "../lib/search";
import type {
  ModuleId,
  ProgressState,
  Question,
  SourceItem,
} from "../types";
import { NAV_ITEMS } from "./HeaderHero";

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

interface PaletteResult {
  id: string;
  kind: SearchKind;
  title: string;
  subtitle: string;
  meta: string;
  action: () => void;
}

interface CommandPaletteProps {
  progress: ProgressState;
  onClose: () => void;
  onSelectQuestion: (question: Question) => void;
  onSelectModule: (id: ModuleId) => void;
  onSelectLesson: (weekId: string, chapterId: string) => void;
  onSelectSource: (source: SourceItem) => void;
}

export function CommandPalette({
  progress,
  onClose,
  onSelectQuestion,
  onSelectModule,
  onSelectLesson,
  onSelectSource,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const totalLessons = ROADMAP.reduce(
    (sum, week) => sum + week.chapters.length,
    0,
  );

  useEffect(() => {
    inputRef.current?.focus();
    document.body.classList.add("palette-open");
    return () => document.body.classList.remove("palette-open");
  }, []);

  const searchIndex = useMemo(
    () =>
      buildSearchIndex({
        questions: QUESTIONS,
        modules: MODULES,
        sources: SOURCES,
        roadmap: ROADMAP,
        masteredIds: new Set(progress.mastered),
      }),
    [progress.mastered],
  );

  const results = useMemo<PaletteResult[]>(() => {
    return searchEntries(searchIndex, query).map((entry) => {
      let action = () => {};
      if (entry.kind === "question") {
        const question = QUESTIONS.find(
          (item) => item.id === entry.refId,
        );
        if (question) action = () => onSelectQuestion(question);
      } else if (entry.kind === "lesson" && entry.parentId) {
        action = () => onSelectLesson(entry.parentId!, entry.refId);
      } else if (entry.kind === "module") {
        action = () => onSelectModule(entry.refId as ModuleId);
      } else if (entry.kind === "source") {
        const source = SOURCES.find((item) => item.id === entry.refId);
        if (source) action = () => onSelectSource(source);
      }
      return {
        id: entry.id,
        kind: entry.kind,
        title: entry.title,
        subtitle: entry.subtitle,
        meta: entry.meta,
        action,
      };
    });
  }, [
    onSelectModule,
    onSelectQuestion,
    onSelectSource,
    onSelectLesson,
    query,
    searchIndex,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (activeIndex >= results.length) {
      setActiveIndex(Math.max(0, results.length - 1));
    }
  }, [activeIndex, results.length]);

  const handleDialogKeyDown = (
    event: ReactKeyboardEvent<HTMLDivElement>,
  ) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === "Tab") {
      event.preventDefault();
      inputRef.current?.focus();
      return;
    }
    if (results.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % results.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex(
        (index) => (index - 1 + results.length) % results.length,
      );
    } else if (event.key === "Home") {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setActiveIndex(results.length - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      results[activeIndex]?.action();
    }
  };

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
        onKeyDown={handleDialogKeyDown}
      >
        <div className="palette-search">
          <Search size={20} />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={`搜索题目、${totalLessons} 节讲义、知识域或来源…`}
            role="combobox"
            aria-expanded="true"
            aria-haspopup="listbox"
            aria-controls="palette-results"
            aria-autocomplete="list"
            aria-activedescendant={
              results[activeIndex]
                ? `palette-option-${results[activeIndex].id}`
                : undefined
            }
          />
          <kbd>ESC</kbd>
        </div>
        <div className="palette-head">
          <span aria-live="polite">
            {query
              ? `搜索结果 · ${results.length}`
              : "高频题目 · 从这里开始"}
          </span>
          <span>↑↓ 选择 · Enter 打开</span>
        </div>
        <div
          id="palette-results"
          className="palette-results"
          role="listbox"
          aria-label="搜索结果"
        >
          {results.map((item, index) => (
            <button
              key={item.id}
              id={`palette-option-${item.id}`}
              type="button"
              role="option"
              aria-selected={index === activeIndex}
              tabIndex={-1}
              className={index === activeIndex ? "is-active" : ""}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={item.action}
            >
              <span className="palette-index">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className={`palette-kind palette-kind--${item.kind}`}>
                {item.kind === "question" ? (
                  <GraduationCap size={16} />
                ) : item.kind === "module" ? (
                  <Network size={16} />
                ) : item.kind === "lesson" ? (
                  <BookOpen size={16} />
                ) : (
                  <Library size={16} />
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
              <p>试试“RoPE”“KV Cache”“FlashAttention”或“FinOps”。</p>
            </div>
          )}
        </div>
        <div className="palette-foot">
          <span>
            <Command size={14} /> K 打开搜索
          </span>
          <span>
            {QUESTIONS.length} 题 · {totalLessons} 讲义 · {MODULES.length} 域 ·{" "}
            {SOURCES.length} 来源
          </span>
        </div>
      </div>
    </div>
  );
}
