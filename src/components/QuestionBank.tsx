import {
  ArrowRight,
  Binary,
  Bookmark,
  BookmarkCheck,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleHelp,
  Clock3,
  Compass,
  Cpu,
  Database,
  ExternalLink,
  Gauge,
  Layers3,
  Search,
  ServerCog,
  Shuffle,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  type CSSProperties,
} from "react";
import { MODULES } from "../data/curriculum";
import { QUESTIONS } from "../data/questions";
import { SOURCES } from "../data/sources";
import { clampPercent } from "../lib/progress";
import type {
  Difficulty,
  KnowledgeModule,
  ModuleId,
  SourceItem,
} from "../types";
import { SectionHeading } from "./LearningSections";

export type QuestionStatusFilter = "all" | "todo" | "mastered" | "bookmarked";

const MODULE_ICONS: Record<ModuleId, LucideIcon> = {
  "gpu-cuda": Cpu,
  "perf-memory": Gauge,
  distributed: Layers3,
  inference: Zap,
  compression: Binary,
  platform: ServerCog,
  "data-network": Database,
  "system-design": Compass,
};

const MODULE_MAP = Object.fromEntries(
  MODULES.map((module) => [module.id, module]),
) as Record<ModuleId, KnowledgeModule>;

const SOURCE_MAP = Object.fromEntries(
  SOURCES.map((source) => [source.id, source]),
) as Record<string, SourceItem>;

interface QuestionBankProps {
  activeId: string;
  setActiveId: (id: string) => void;
  moduleFilter: ModuleId | "all";
  setModuleFilter: (id: ModuleId | "all") => void;
  query: string;
  setQuery: (query: string) => void;
  difficulty: Difficulty | "all";
  setDifficulty: (difficulty: Difficulty | "all") => void;
  status: QuestionStatusFilter;
  setStatus: (status: QuestionStatusFilter) => void;
  answerOpen: boolean;
  setAnswerOpen: (open: boolean) => void;
  mastered: string[];
  bookmarks: string[];
  onToggleMastered: (id: string) => void;
  onToggleBookmark: (id: string) => void;
  onRandom: () => void;
}

export function QuestionBankSection({
  activeId,
  setActiveId,
  moduleFilter,
  setModuleFilter,
  query,
  setQuery,
  difficulty,
  setDifficulty,
  status,
  setStatus,
  answerOpen,
  setAnswerOpen,
  mastered,
  bookmarks,
  onToggleMastered,
  onToggleBookmark,
  onRandom,
}: QuestionBankProps) {
  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return QUESTIONS.filter((question) => {
      if (moduleFilter !== "all" && question.module !== moduleFilter) return false;
      if (difficulty !== "all" && question.difficulty !== difficulty) return false;
      if (status === "todo" && mastered.includes(question.id)) return false;
      if (status === "mastered" && !mastered.includes(question.id)) return false;
      if (status === "bookmarked" && !bookmarks.includes(question.id)) return false;
      if (
        keyword &&
        ![
          question.title,
          question.answer,
          question.tags.join(" "),
          MODULE_MAP[question.module].title,
        ]
          .join(" ")
          .toLowerCase()
          .includes(keyword)
      ) {
        return false;
      }
      return true;
    });
  }, [bookmarks, difficulty, mastered, moduleFilter, query, status]);

  useEffect(() => {
    if (filtered.length === 0) return;
    if (!filtered.some((question) => question.id === activeId)) {
      setActiveId(filtered[0].id);
    }
  }, [activeId, filtered, setActiveId]);

  const activeQuestion =
    filtered.find((question) => question.id === activeId) ??
    filtered[0] ??
    null;
  const activeIndex = activeQuestion
    ? QUESTIONS.findIndex((question) => question.id === activeQuestion.id)
    : -1;
  const activeModule = activeQuestion
    ? MODULE_MAP[activeQuestion.module]
    : MODULE_MAP.inference;
  const ActiveIcon = activeQuestion
    ? MODULE_ICONS[activeQuestion.module]
    : Search;
  const isMastered = activeQuestion
    ? mastered.includes(activeQuestion.id)
    : false;
  const isBookmarked = activeQuestion
    ? bookmarks.includes(activeQuestion.id)
    : false;
  const currentFilteredIndex = activeQuestion
    ? filtered.findIndex((question) => question.id === activeQuestion.id)
    : -1;

  const resetFilters = () => {
    setQuery("");
    setDifficulty("all");
    setStatus("all");
    setModuleFilter("all");
  };

  const moveQuestion = (direction: -1 | 1) => {
    if (filtered.length === 0) return;
    const nextIndex =
      (currentFilteredIndex + direction + filtered.length) % filtered.length;
    setActiveId(filtered[nextIndex].id);
  };

  return (
    <section id="questions" className="content-section question-section">
      <div className="section-wrap">
        <SectionHeading
          index="03"
          eyebrow="FLASH CARD BANK"
          title="42 道题，按面试官追问的方式练"
          description="每题不是一句标准答案，而是“30 秒速答 → 关键点 → 继续追问 → 易错点”。先遮住答案口述，再看漏了什么。"
          aside={
            <div className="mastery-count">
              <div>
                <span>已掌握</span>
                <strong>
                  {mastered.length}
                  <small> / {QUESTIONS.length}</small>
                </strong>
              </div>
              <div className="progress-track">
                <span
                  style={{
                    width: `${clampPercent(mastered.length, QUESTIONS.length)}%`,
                  }}
                />
              </div>
            </div>
          }
        />

        <div className="question-toolbar">
          <label className="search-field">
            <Search size={17} />
            <span className="sr-only">搜索题库</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索 KV Cache、ZeRO、vLLM、RDMA…"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="清空搜索"
              >
                <X size={15} />
              </button>
            )}
          </label>
          <div className="filter-group" role="group" aria-label="筛选题目">
            <label>
              <span>难度</span>
              <select
                value={difficulty}
                onChange={(event) =>
                  setDifficulty(event.target.value as Difficulty | "all")
                }
              >
                <option value="all">全部难度</option>
                <option value="基础">基础</option>
                <option value="进阶">进阶</option>
                <option value="高频">高频</option>
              </select>
            </label>
            <label>
              <span>状态</span>
              <select
                value={status}
                onChange={(event) =>
                  setStatus(event.target.value as QuestionStatusFilter)
                }
              >
                <option value="all">全部状态</option>
                <option value="todo">待掌握</option>
                <option value="mastered">已掌握</option>
                <option value="bookmarked">已收藏</option>
              </select>
            </label>
          </div>
          <button
            className="button button--outline random-button"
            type="button"
            onClick={onRandom}
          >
            <Shuffle size={17} />
            随机抽题
          </button>
        </div>

        <div
          className="module-filter-row"
          role="group"
          aria-label="按知识模块筛选"
        >
          <button
            type="button"
            className={moduleFilter === "all" ? "is-active" : ""}
            aria-pressed={moduleFilter === "all"}
            onClick={() => setModuleFilter("all")}
          >
            全部 <span>{QUESTIONS.length}</span>
          </button>
          {MODULES.map((module) => (
            <button
              key={module.id}
              type="button"
              className={moduleFilter === module.id ? "is-active" : ""}
              aria-pressed={moduleFilter === module.id}
              style={{ "--module-accent": module.accent } as CSSProperties}
              onClick={() => setModuleFilter(module.id)}
            >
              {module.title}
              <span>
                {
                  QUESTIONS.filter(
                    (question) => question.module === module.id,
                  ).length
                }
              </span>
            </button>
          ))}
        </div>

        <div className="question-workspace">
          <aside className="question-index">
            <div className="question-index__head">
              <span>题目索引</span>
              <strong>{filtered.length} 题</strong>
            </div>
            <div className="question-list">
              {filtered.length > 0 ? (
                filtered.map((question, index) => {
                  const module = MODULE_MAP[question.module];
                  const done = mastered.includes(question.id);
                  return (
                    <button
                      key={question.id}
                      type="button"
                      className={`question-list-item ${
                        question.id === activeQuestion?.id ? "is-active" : ""
                      }`}
                      aria-current={
                        question.id === activeQuestion?.id ? "true" : undefined
                      }
                      onClick={() => {
                        setActiveId(question.id);
                        setAnswerOpen(true);
                      }}
                    >
                      <span
                        className="question-dot"
                        style={
                          { "--dot-color": module.accent } as CSSProperties
                        }
                      />
                      <span className="question-list-copy">
                        <small>
                          {String(index + 1).padStart(2, "0")} · {module.title}
                        </small>
                        <strong>{question.title}</strong>
                      </span>
                      <span
                        className={`question-state ${done ? "is-done" : ""}`}
                      >
                        <span className="sr-only">
                          {done ? "已掌握" : "未掌握"}
                        </span>
                        {done ? (
                          <Check size={14} aria-hidden="true" />
                        ) : (
                          <Circle size={13} aria-hidden="true" />
                        )}
                      </span>
                    </button>
                  );
                })
              ) : (
                <div className="question-empty">
                  <Search size={26} />
                  <strong>没有匹配的题</strong>
                  <p>换一个关键词，或清空筛选条件。</p>
                  <button
                    type="button"
                    onClick={resetFilters}
                  >
                    重置筛选
                  </button>
                </div>
              )}
            </div>
          </aside>

          {activeQuestion ? (
            <article
              className="question-stage"
              tabIndex={-1}
              style={
                { "--module-accent": activeModule.accent } as CSSProperties
              }
            >
            <div className="question-stage__stripe" />
            <div className="question-meta">
              <div className="question-meta__left">
                <span className="q-index">
                  Q{String(activeIndex + 1).padStart(2, "0")}
                </span>
                <span className="q-module">
                  <ActiveIcon size={15} />
                  {activeModule.title}
                </span>
                <span
                  className={`q-difficulty q-difficulty--${activeQuestion.difficulty}`}
                >
                  {activeQuestion.difficulty}
                </span>
              </div>
              <div className="question-meta__right">
                <span>
                  <Zap size={14} /> 信号 {activeQuestion.frequency}
                </span>
                <span>
                  <Clock3 size={14} /> {activeQuestion.minutes} min
                </span>
                <button
                  type="button"
                  className={`bookmark-button ${
                    isBookmarked ? "is-active" : ""
                  }`}
                  onClick={() => onToggleBookmark(activeQuestion.id)}
                  aria-label={isBookmarked ? "取消收藏" : "收藏题目"}
                >
                  {isBookmarked ? (
                    <BookmarkCheck size={18} />
                  ) : (
                    <Bookmark size={18} />
                  )}
                </button>
              </div>
            </div>

            <div className="question-title-row">
              <h3>{activeQuestion.title}</h3>
              <button
                type="button"
                className="answer-toggle"
                onClick={() => setAnswerOpen(!answerOpen)}
              >
                {answerOpen ? "遮住答案自测" : "显示参考答案"}
                {answerOpen ? (
                  <ChevronLeft size={17} />
                ) : (
                  <ChevronRight size={17} />
                )}
              </button>
            </div>

            <div className="question-tags">
              {activeQuestion.tags.map((tag) => (
                <span key={tag}>#{tag}</span>
              ))}
            </div>

            {!answerOpen ? (
              <div className="self-test-cover">
                <div className="self-test-icon">
                  <CircleHelp size={28} />
                </div>
                <span>先别急着看答案</span>
                <h4>给自己 60 秒，按“结论 → 机制 → 取舍”讲一遍</h4>
                <p>
                  能画出结构、写出公式，并主动说出一个常见误区，才算真正掌握。
                </p>
                <button
                  className="button button--primary"
                  type="button"
                  onClick={() => setAnswerOpen(true)}
                >
                  查看参考答案
                  <ArrowRight size={17} />
                </button>
              </div>
            ) : (
              <div className="answer-body">
                <div className="answer-lead">
                  <span className="answer-label">30 秒速答</span>
                  <p>{activeQuestion.answer}</p>
                </div>

                <div className="answer-grid">
                  <div className="answer-points">
                    <span className="answer-label">展开时补上这几点</span>
                    <ul>
                      {activeQuestion.points.map((point) => (
                        <li key={point}>
                          <Check size={16} />
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="answer-notes">
                    {activeQuestion.formula && (
                      <div className="note-box note-box--formula">
                        <span>FORMULA / 速算</span>
                        <code>{activeQuestion.formula}</code>
                      </div>
                    )}
                    <div className="note-box note-box--follow">
                      <span>FOLLOW-UP / 继续追问</span>
                      <p>{activeQuestion.followUp}</p>
                    </div>
                    <div className="note-box note-box--pitfall">
                      <span>WATCH OUT / 常见误区</span>
                      <p>{activeQuestion.pitfall}</p>
                    </div>
                  </div>
                </div>

                <div className="answer-sources">
                  <span>依据来源</span>
                  <div>
                    {Array.from(new Set(activeQuestion.sourceIds)).map(
                      (sourceId) => {
                        const source = SOURCE_MAP[sourceId];
                        if (!source) return null;
                        return (
                          <a
                            key={`${activeQuestion.id}:${sourceId}`}
                            href={source.url}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {source.title}
                            <ExternalLink size={12} />
                          </a>
                        );
                      },
                    )}
                  </div>
                </div>
              </div>
            )}

            <div className="question-stage__footer">
              <div className="question-nav">
                <button
                  type="button"
                  onClick={() => moveQuestion(-1)}
                  disabled={filtered.length < 2}
                >
                  <ChevronLeft size={18} />
                  上一题
                </button>
                <span>
                  {filtered.length > 0
                    ? `${currentFilteredIndex + 1} / ${filtered.length}`
                    : "0 / 0"}
                </span>
                <button
                  type="button"
                  onClick={() => moveQuestion(1)}
                  disabled={filtered.length < 2}
                >
                  下一题
                  <ChevronRight size={18} />
                </button>
              </div>
              <button
                type="button"
                className={`master-button ${isMastered ? "is-done" : ""}`}
                onClick={() => onToggleMastered(activeQuestion.id)}
              >
                {isMastered ? (
                  <CheckCircle2 size={18} />
                ) : (
                  <Circle size={18} />
                )}
                {isMastered ? "已掌握" : "标记为已掌握"}
              </button>
            </div>
            </article>
          ) : (
            <article
              className="question-stage question-stage--empty"
              tabIndex={-1}
            >
              <div className="question-empty-stage">
                <span className="question-empty-stage__icon">
                  <Search size={30} />
                </span>
                <span>NO MATCHED QUESTION</span>
                <h3>当前筛选条件下没有题目</h3>
                <p>
                  右侧不会展示或操作被筛掉的题，也不会改动你的掌握进度。调整搜索词或重置筛选后继续。
                </p>
                <button type="button" onClick={resetFilters}>
                  重置全部筛选
                </button>
              </div>
            </article>
          )}
        </div>
      </div>
    </section>
  );
}
