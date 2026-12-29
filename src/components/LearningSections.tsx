import {
  ArrowRight,
  ArrowUpRight,
  Binary,
  BookOpen,
  Check,
  CheckCircle2,
  CircleHelp,
  Clock3,
  Compass,
  Cpu,
  Database,
  ExternalLink,
  Gauge,
  Layers3,
  ServerCog,
  Target,
  Zap,
  type LucideIcon,
} from "lucide-react";
import {
  useEffect,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { MODULES } from "../data/curriculum";
import { QUESTIONS } from "../data/questions";
import { ROADMAP } from "../data/roadmap";
import { SOURCES } from "../data/sources";
import {
  focusTab,
  getTabTargetIndex,
} from "../lib/a11y";
import {
  focusElementWithoutScroll,
  scrollElementIntoView,
} from "../lib/motion";
import type {
  KnowledgeModule,
  ModuleId,
  RoadmapChapter,
  RoadmapWeek,
  SourceItem,
} from "../types";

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

const WEEK_ACCENTS = ["#ff5c35", "#0f9088", "#2e62d6", "#df4b72"];

function percent(value: number, total: number) {
  return total === 0 ? 0 : Math.round((value / total) * 100);
}

interface SectionHeadingProps {
  index: string;
  eyebrow: string;
  title: string;
  description: string;
  aside?: ReactNode;
}

export function SectionHeading({
  index,
  eyebrow,
  title,
  description,
  aside,
}: SectionHeadingProps) {
  return (
    <div className="section-heading">
      <div className="section-heading__main">
        <span className="section-index">{index}</span>
        <div>
          <span className="section-eyebrow">{eyebrow}</span>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
      </div>
      {aside && <div className="section-heading__aside">{aside}</div>}
    </div>
  );
}

interface RoadmapSectionProps {
  roadmapChecks: string[];
  onToggleTask: (id: string) => void;
  totalChapters: number;
  focusRequest: {
    weekId: string;
    chapterId: string;
    nonce: number;
  } | null;
}

export function RoadmapSection({
  roadmapChecks,
  onToggleTask,
  totalChapters,
  focusRequest,
}: RoadmapSectionProps) {
  const [activeWeek, setActiveWeek] = useState(0);
  const [activeChapterId, setActiveChapterId] = useState(
    ROADMAP[0].chapters[0].id,
  );
  const week = ROADMAP[activeWeek];
  const weekDone = week.chapters.filter((chapter) =>
    roadmapChecks.includes(`${week.id}:${chapter.id}`),
  ).length;
  const weekPercent = percent(weekDone, week.chapters.length);

  const selectWeek = (index: number) => {
    setActiveWeek(index);
    setActiveChapterId(ROADMAP[index].chapters[0].id);
  };

  useEffect(() => {
    if (!focusRequest) return;
    const weekIndex = ROADMAP.findIndex(
      (item) => item.id === focusRequest.weekId,
    );
    const targetWeek = ROADMAP[weekIndex];
    if (
      weekIndex < 0 ||
      !targetWeek?.chapters.some(
        (chapter) => chapter.id === focusRequest.chapterId,
      )
    ) {
      return;
    }
    setActiveWeek(weekIndex);
    setActiveChapterId(focusRequest.chapterId);
    const timer = window.setTimeout(() => {
      const target = document.getElementById(
        `lesson-${focusRequest.weekId}-${focusRequest.chapterId}`,
      );
      scrollElementIntoView(target);
      focusElementWithoutScroll(
        target instanceof HTMLElement ? target : null,
      );
    }, 50);
    return () => window.clearTimeout(timer);
  }, [focusRequest]);

  const jumpToChapter = (chapterId: string) => {
    setActiveChapterId(chapterId);
    scrollElementIntoView(
      document.getElementById(`lesson-${week.id}-${chapterId}`),
    );
  };

  const handleWeekTabKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    const targetIndex = getTabTargetIndex(
      event.key,
      index,
      ROADMAP.length,
    );
    if (targetIndex === null) return;
    event.preventDefault();
    selectWeek(targetIndex);
    focusTab(`week-tab-${ROADMAP[targetIndex].id}`);
  };

  return (
    <section id="roadmap" className="content-section roadmap-section">
      <div className="section-wrap">
        <SectionHeading
          index="01"
          eyebrow="STUDY ROADMAP"
          title="四周知识讲义：把原理讲到能推导"
          description="每周 10 节完整讲义，从核心结论、工作机制、公式与对比表，一直讲到面试问法和常见误区。章节目录与已读进度只是导航，正文才是主体。"
          aside={
            <div className="roadmap-total">
              <span>已读章节</span>
              <strong>
                {roadmapChecks.length}
                <small> / {totalChapters}</small>
              </strong>
            </div>
          }
        />

        <div className="week-tabs" role="tablist" aria-label="学习周">
          {ROADMAP.map((item, index) => {
            const done = item.chapters.filter((chapter) =>
              roadmapChecks.includes(`${item.id}:${chapter.id}`),
            ).length;
            return (
              <button
                key={item.id}
                id={`week-tab-${item.id}`}
                type="button"
                role="tab"
                aria-selected={activeWeek === index}
                aria-controls="roadmap-panel"
                tabIndex={activeWeek === index ? 0 : -1}
                className={activeWeek === index ? "is-active" : ""}
                onClick={() => selectWeek(index)}
                onKeyDown={(event) =>
                  handleWeekTabKeyDown(event, index)
                }
              >
                <span>{item.week}</span>
                <strong>{item.theme}</strong>
                <small>
                  {done}/{item.chapters.length}
                </small>
              </button>
            );
          })}
        </div>

        <div
          id="roadmap-panel"
          className="roadmap-board"
          role="tabpanel"
          aria-labelledby={`week-tab-${week.id}`}
          tabIndex={0}
        >
          <div className="roadmap-brief">
            <span className="roadmap-week-label">
              {week.week} / {week.theme}
            </span>
            <h3>{week.title}</h3>
            <p className="roadmap-subtitle">{week.subtitle}</p>

            <nav className="roadmap-outline" aria-label={`${week.week} 章节目录`}>
              <span>本章讲义</span>
              {week.chapters.map((chapter) => (
                <button
                  key={chapter.id}
                  type="button"
                  className={
                    activeChapterId === chapter.id ? "is-active" : ""
                  }
                  aria-current={
                    activeChapterId === chapter.id ? "true" : undefined
                  }
                  onClick={() => jumpToChapter(chapter.id)}
                >
                  <small>{chapter.index}</small>
                  <strong>{chapter.title}</strong>
                  {roadmapChecks.includes(`${week.id}:${chapter.id}`) && (
                    <Check size={14} />
                  )}
                </button>
              ))}
            </nav>

            <div className="roadmap-outcome">
              <Target size={20} />
              <div>
                <span>学完这一周，你应该能</span>
                <p>{week.outcome}</p>
              </div>
            </div>
            <div className="roadmap-progress">
              <div>
                <span>本周完成度</span>
                <strong>{weekPercent}%</strong>
              </div>
              <div className="progress-track">
                <span style={{ width: `${weekPercent}%` }} />
              </div>
              <p>
                {weekDone} / {week.chapters.length} 节讲义已读完
              </p>
            </div>
          </div>

          <div className="roadmap-lessons">
            {week.chapters.map((chapter) => (
              <LessonCard
                key={`${week.id}:${chapter.id}`}
                week={week}
                weekIndex={activeWeek}
                chapter={chapter}
                checked={roadmapChecks.includes(`${week.id}:${chapter.id}`)}
                active={activeChapterId === chapter.id}
                onActivate={() => setActiveChapterId(chapter.id)}
                onToggle={() => onToggleTask(`${week.id}:${chapter.id}`)}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

interface LessonCardProps {
  week: RoadmapWeek;
  weekIndex: number;
  chapter: RoadmapChapter;
  checked: boolean;
  active: boolean;
  onActivate: () => void;
  onToggle: () => void;
}

function LessonCard({
  week,
  weekIndex,
  chapter,
  checked,
  active,
  onActivate,
  onToggle,
}: LessonCardProps) {
  const sourceLinks = Array.from(new Set(chapter.sourceIds))
    .map((id) => SOURCE_MAP[id])
    .filter((source): source is SourceItem => Boolean(source));

  return (
    <article
      id={`lesson-${week.id}-${chapter.id}`}
      tabIndex={-1}
      className={`lesson-card ${active ? "is-active" : ""} ${
        checked ? "is-checked" : ""
      }`}
      style={
        { "--lesson-accent": WEEK_ACCENTS[weekIndex] } as CSSProperties
      }
      onMouseEnter={onActivate}
    >
      <header className="lesson-head">
        <div className="lesson-meta">
          <span className="lesson-index">{chapter.index}</span>
          <span className={`lesson-level lesson-level--${chapter.level}`}>
            {chapter.level}
          </span>
          <span>
            <Clock3 size={14} />
            {chapter.minutes} 分钟
          </span>
        </div>
        <h3>{chapter.title}</h3>
        <p className="lesson-summary">{chapter.summary}</p>
      </header>

      <div className="lesson-body">
        <div className="lesson-readings">
          {chapter.readings.map((reading) => (
            <section className="lesson-reading" key={reading.heading}>
              <h4>{reading.heading}</h4>
              <p>{reading.body}</p>
              {reading.bullets && (
                <ul>
                  {reading.bullets.map((bullet) => (
                    <li key={bullet}>
                      <CheckCircle2 size={16} />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>

        {chapter.formula && (
          <div className="lesson-formula">
            <div>
              <BookOpen size={17} />
              <span>{chapter.formula.label}</span>
            </div>
            <code>{chapter.formula.expression}</code>
            <p>{chapter.formula.note}</p>
          </div>
        )}

        {chapter.table && (
          <div className="lesson-table-block">
            <div className="lesson-table-title">
              <span>COMPARE</span>
              <strong>{chapter.table.title}</strong>
            </div>
            <div className="lesson-table-wrap">
              <table>
                <thead>
                  <tr>
                    {chapter.table.headers.map((header) => (
                      <th key={header}>{header}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {chapter.table.rows.map((row) => (
                    <tr key={row[0]}>
                      {row.map((cell, index) => (
                        <td key={`${row[0]}:${index}`}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="lesson-coach">
          <section className="lesson-interview">
            <div className="lesson-coach-label">
              <CircleHelp size={16} />
              面试会这样问
            </div>
            <h4>{chapter.interview.question}</h4>
            <p>{chapter.interview.answer}</p>
          </section>
          <section className="lesson-pitfall">
            <div className="lesson-coach-label">
              <Zap size={16} />
              易错点 / 追问边界
            </div>
            <p>{chapter.pitfall}</p>
          </section>
        </div>

        <div className="lesson-sources">
          <span>延伸阅读</span>
          <div>
            {sourceLinks.map((source) => (
              <a
                key={source.id}
                href={source.url}
                target="_blank"
                rel="noreferrer"
              >
                {source.title}
                <ExternalLink size={12} />
              </a>
            ))}
          </div>
        </div>
      </div>

      <footer className="lesson-foot">
        <div className="lesson-takeaway">
          <span>一句话记忆</span>
          <p>{chapter.takeaway}</p>
        </div>
        <button
          type="button"
          className={`lesson-read-button ${checked ? "is-done" : ""}`}
          aria-pressed={checked}
          onClick={onToggle}
        >
          {checked ? <CheckCircle2 size={17} /> : <BookOpen size={17} />}
          {checked ? "已读完" : "这一节看懂了"}
        </button>
      </footer>
    </article>
  );
}

export function KnowledgeMapSection({
  onFocusModule,
}: {
  onFocusModule: (id: ModuleId) => void;
}) {
  const [selectedId, setSelectedId] = useState<ModuleId>("inference");
  const selected = MODULE_MAP[selectedId];
  const selectedQuestions = QUESTIONS.filter(
    (question) => question.module === selectedId,
  );

  return (
    <section id="atlas" className="content-section atlas-section">
      <div className="section-wrap">
        <SectionHeading
          index="02"
          eyebrow="KNOWLEDGE ATLAS"
          title="先有地图，再进细节"
          description="八个模块按“从单卡到集群、从训练到推理”的顺序排列。点一个知识域，右侧会给出心智模型、必知点与面试切入方式。"
          aside={
            <div className="atlas-legend">
              <span>
                <i className="legend-dot legend-dot--warm" />
                基础与性能
              </span>
              <span>
                <i className="legend-dot legend-dot--cool" />
                系统与平台
              </span>
            </div>
          }
        />

        <div className="atlas-layout">
          <div className="atlas-grid">
            {MODULES.map((module) => {
              const Icon = MODULE_ICONS[module.id];
              const count = QUESTIONS.filter(
                (question) => question.module === module.id,
              ).length;
              const style = {
                "--module-accent": module.accent,
              } as CSSProperties;
              return (
                <button
                  key={module.id}
                  type="button"
                  className={`atlas-card ${selectedId === module.id ? "is-active" : ""}`}
                  aria-pressed={selectedId === module.id}
                  style={style}
                  onClick={() => setSelectedId(module.id)}
                >
                  <div className="atlas-card__top">
                    <span className="atlas-number">{module.index}</span>
                    <span className="atlas-icon">
                      <Icon size={20} />
                    </span>
                  </div>
                  <span className="atlas-en">{module.en}</span>
                  <h3>{module.title}</h3>
                  <p>{module.summary}</p>
                  <div className="atlas-card__foot">
                    <span>{count} 道闪卡</span>
                    <span>{module.time}</span>
                    <span className="atlas-arrow">
                      <ArrowUpRight size={17} />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <aside
            className="atlas-inspector"
            style={{ "--module-accent": selected.accent } as CSSProperties}
          >
            <div className="inspector-top">
              <span className="inspector-index">{selected.index} / 08</span>
              <span className="inspector-signal">
                面经信号 <strong>{selected.signal}%</strong>
              </span>
            </div>
            <span className="inspector-en">{selected.en}</span>
            <h3>{selected.title}</h3>
            <p className="inspector-summary">{selected.summary}</p>

            <div className="inspector-block">
              <span className="inspector-label">先记住这 3 件事</span>
              <ul className="check-list">
                {selected.mustKnow.map((item) => (
                  <li key={item}>
                    <CheckCircle2 size={17} />
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="inspector-quote">
              <span>MENTAL MODEL</span>
              <p>{selected.mentalModel}</p>
            </div>

            <div className="inspector-block">
              <span className="inspector-label">面试会怎么切</span>
              <p className="inspector-angle">{selected.interviewAngle}</p>
            </div>

            <button
              type="button"
              className="button button--dark inspector-button"
              onClick={() => onFocusModule(selected.id)}
            >
              练这个模块的 {selectedQuestions.length} 道题
              <ArrowRight size={17} />
            </button>
          </aside>
        </div>
      </div>
    </section>
  );
}
