import {
  ArrowRight,
  ArrowUpRight,
  Binary,
  Check,
  CheckCircle2,
  Compass,
  Cpu,
  Database,
  Gauge,
  Layers3,
  ServerCog,
  Target,
  Zap,
  type LucideIcon,
} from "lucide-react";
import {
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { MODULES, ROADMAP } from "../data/curriculum";
import { QUESTIONS } from "../data/questions";
import type { KnowledgeModule, ModuleId } from "../types";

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
  totalTasks: number;
}

export function RoadmapSection({
  roadmapChecks,
  onToggleTask,
  totalTasks,
}: RoadmapSectionProps) {
  const [activeWeek, setActiveWeek] = useState(0);
  const week = ROADMAP[activeWeek];
  const weekDone = week.days.filter((day) =>
    roadmapChecks.includes(`${week.id}:${day.day}`),
  ).length;
  const weekPercent = percent(weekDone, week.days.length);

  return (
    <section id="roadmap" className="content-section roadmap-section">
      <div className="section-wrap">
        <SectionHeading
          index="01"
          eyebrow="STUDY ROADMAP"
          title="四周，把知识变成可讲出的答案"
          description="每周一个主线目标，每天一个可验收产出。勾选会保存在浏览器里，不需要登录。"
          aside={
            <div className="roadmap-total">
              <span>总任务</span>
              <strong>
                {roadmapChecks.length}
                <small> / {totalTasks}</small>
              </strong>
            </div>
          }
        />

        <div className="week-tabs" role="tablist" aria-label="学习周">
          {ROADMAP.map((item, index) => {
            const done = item.days.filter((day) =>
              roadmapChecks.includes(`${item.id}:${day.day}`),
            ).length;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={activeWeek === index}
                className={activeWeek === index ? "is-active" : ""}
                onClick={() => setActiveWeek(index)}
              >
                <span>{item.week}</span>
                <strong>{item.theme}</strong>
                <small>
                  {done}/{item.days.length}
                </small>
              </button>
            );
          })}
        </div>

        <div className="roadmap-board">
          <div className="roadmap-brief">
            <span className="roadmap-week-label">
              {week.week} / {week.theme}
            </span>
            <h3>{week.title}</h3>
            <p className="roadmap-subtitle">{week.subtitle}</p>
            <div className="roadmap-outcome">
              <Target size={20} />
              <div>
                <span>本周验收标准</span>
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
                {weekDone} / {week.days.length} 天任务已完成
              </p>
            </div>
          </div>

          <div className="roadmap-days">
            {week.days.map((day) => {
              const taskId = `${week.id}:${day.day}`;
              const checked = roadmapChecks.includes(taskId);
              return (
                <button
                  key={taskId}
                  type="button"
                  className={`roadmap-day ${checked ? "is-done" : ""}`}
                  aria-pressed={checked}
                  onClick={() => onToggleTask(taskId)}
                >
                  <span className="day-check">
                    {checked ? <Check size={16} /> : <span />}
                  </span>
                  <span className="day-badge">{day.day}</span>
                  <span className="day-copy">
                    <strong>{day.title}</strong>
                    <span>{day.task}</span>
                  </span>
                  <span className="day-output">
                    <small>OUTPUT</small>
                    {day.output}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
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
