import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Library,
  RadioTower,
  Search,
  Target,
  X,
} from "lucide-react";
import {
  useMemo,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  ANSWER_FRAMEWORK,
  COMPANIES,
  REPORT_STATS,
  ROLE_TRACKS,
} from "../data/curriculum";
import { SOURCES } from "../data/sources";
import { focusTab, getTabTargetIndex } from "../lib/a11y";
import type {
  CompanyProfile,
  SourceItem,
  SourceType,
} from "../types";
import { SectionHeading } from "./LearningSections";

export function InterviewRadarSection() {
  const [activeCompanyId, setActiveCompanyId] = useState(COMPANIES[0].id);
  const company =
    COMPANIES.find((item) => item.id === activeCompanyId) ?? COMPANIES[0];
  const handleCompanyTabKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    const targetIndex = getTabTargetIndex(
      event.key,
      index,
      COMPANIES.length,
    );
    if (targetIndex === null) return;
    event.preventDefault();
    const target = COMPANIES[targetIndex];
    setActiveCompanyId(target.id);
    focusTab(`company-tab-${target.id}`);
  };

  return (
    <section id="radar" className="content-section radar-section">
      <div className="section-wrap">
        <SectionHeading
          index="04"
          eyebrow="INTERVIEW RADAR"
          title="面经不是押题，是信号分布"
          description="把 181 份公开 AI Infra 面经做关键词覆盖与公司风格归纳。它告诉你时间该花在哪，而不是承诺某家公司“必考”。"
          aside={
            <div className="radar-stamp">
              <RadioTower size={18} />
              <span>
                181 REPORTS
                <br />
                <strong>2026.12.28</strong>
              </span>
            </div>
          }
        />

        <div className="radar-overview">
          <div className="signal-board">
            <div className="signal-board__head">
              <div>
                <span>DOCUMENT COVERAGE</span>
                <h3>样本里，哪些词最常出现？</h3>
              </div>
              <small>一份面经可能命中多个主题</small>
            </div>
            <div className="signal-board__grid">
              {REPORT_STATS.signals.map((signal, index) => (
                <div className="radar-bar" key={signal.label}>
                  <span className="radar-bar__rank">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <strong>{signal.label}</strong>
                  <div className="radar-bar__track">
                    <span style={{ width: `${signal.value}%` }} />
                  </div>
                  <span className="radar-bar__value">{signal.value}%</span>
                  <small>{signal.count} 份</small>
                </div>
              ))}
            </div>
          </div>

          <div className="radar-readout">
            <span className="readout-kicker">WHAT IT MEANS</span>
            <h3>三条复习结论</h3>
            <ol>
              <li>
                <span>01</span>
                <div>
                  <strong>“算子 + CUDA”是硬门槛</strong>
                  <p>
                    超过六成样本提到算子、38% 提到 CUDA；只会推理框架 API
                    不够，要能追到内存与 kernel。
                  </p>
                </div>
              </li>
              <li>
                <span>02</span>
                <div>
                  <strong>推理是最大公约数</strong>
                  <p>
                    56% 的样本涉及推理，KV Cache、PagedAttention、量化和
                    batching 是跨公司通用语言。
                  </p>
                </div>
              </li>
              <li>
                <span>03</span>
                <div>
                  <strong>项目深挖决定上限</strong>
                  <p>
                    面经里的知识题只是入口，面试官很快会追到“你的瓶颈、实验、指标与失败经验”。
                  </p>
                </div>
              </li>
            </ol>
            <div className="readout-method">
              <strong>统计口径</strong>
              <p>
                AIInfraGuide 面试目录 181 份 Markdown，按文档级关键词命中次数粗略归类；并非词频，也不代表公司官方要求。
              </p>
            </div>
          </div>
        </div>

        <div className="company-radar">
          <div className="company-tabs" role="tablist" aria-label="目标团队">
            {COMPANIES.map((item, index) => (
              <button
                key={item.id}
                id={`company-tab-${item.id}`}
                type="button"
                role="tab"
                aria-selected={item.id === activeCompanyId}
                aria-controls="company-panel"
                tabIndex={item.id === activeCompanyId ? 0 : -1}
                className={item.id === activeCompanyId ? "is-active" : ""}
                style={
                  { "--company-accent": item.accent } as CSSProperties
                }
                onClick={() => setActiveCompanyId(item.id)}
                onKeyDown={(event) =>
                  handleCompanyTabKeyDown(event, index)
                }
              >
                <span>{item.name}</span>
                <small>{item.reports}</small>
              </button>
            ))}
          </div>
          <CompanyPanel
            company={company}
            labelledBy={`company-tab-${company.id}`}
          />
        </div>

        <div className="track-section">
          <div className="subsection-title">
            <span>ROLE TRACKS</span>
            <h3>同一个 AI Infra，四条准备路线</h3>
            <p>
              岗位名字可能相同，真正区分候选人的是“你做过哪个约束下的系统”。
            </p>
          </div>
          <div className="track-grid">
            {ROLE_TRACKS.map((track, index) => (
              <article className="track-card" key={track.id}>
                <div className="track-card__head">
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <small>{track.en}</small>
                </div>
                <h4>{track.name}</h4>
                <p>{track.fit}</p>
                <div className="track-tags">
                  {track.core.map((item) => (
                    <span key={item}>{item}</span>
                  ))}
                </div>
                <dl>
                  <div>
                    <dt>代表作</dt>
                    <dd>{track.proof}</dd>
                  </div>
                  <div>
                    <dt>常见短板</dt>
                    <dd>{track.risk}</dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        </div>

        <div className="framework-section">
          <div className="framework-head">
            <div>
              <span>45-MINUTE FRAMEWORK</span>
              <h3>系统设计题，按这五步写满白板</h3>
            </div>
            <p>
              不要从组件名开场。先让面试官看到你如何定义问题、量化约束，再展示架构与取舍。
            </p>
          </div>
          <div className="framework-steps">
            {ANSWER_FRAMEWORK.map((item, index) => (
              <div className="framework-step" key={item.step}>
                <span className="framework-number">{item.step}</span>
                <strong>{item.title}</strong>
                <p>{item.text}</p>
                {index < ANSWER_FRAMEWORK.length - 1 && (
                  <ArrowRight className="framework-arrow" size={19} />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function CompanyPanel({
  company,
  labelledBy,
}: {
  company: CompanyProfile;
  labelledBy: string;
}) {
  return (
    <article
      id="company-panel"
      className="company-panel"
      role="tabpanel"
      aria-labelledby={labelledBy}
      tabIndex={0}
      style={{ "--company-accent": company.accent } as CSSProperties}
    >
      <div className="company-panel__identity">
        <span className="company-group">{company.group}</span>
        <h3>{company.name}</h3>
        <div className="company-signal">
          <span>面试强度</span>
          <div
            className="signal-dots"
            aria-label={`面试强度 ${company.signal} / 100`}
          >
            {Array.from({ length: 10 }).map((_, index) => (
              <i
                key={index}
                className={
                  index < Math.round(company.signal / 10) ? "is-on" : ""
                }
              />
            ))}
          </div>
          <strong>{company.signal}</strong>
        </div>
        <p className="company-style">{company.style}</p>
        <div className="company-focus">
          {company.focus.map((item) => (
            <span key={item}>{item}</span>
          ))}
        </div>
      </div>
      <div className="company-panel__content">
        <div className="company-questions">
          <span className="company-label">公开面经里的典型问法</span>
          <ol>
            {company.questions.map((question) => (
              <li key={question}>{question}</li>
            ))}
          </ol>
        </div>
        <div className="company-prep">
          <Target size={20} />
          <div>
            <span>准备建议</span>
            <p>{company.prep}</p>
          </div>
        </div>
      </div>
    </article>
  );
}

export function SourcesSection() {
  const [type, setType] = useState<SourceType | "all">("all");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return SOURCES.filter((source) => {
      if (type !== "all" && source.type !== type) return false;
      if (
        keyword &&
        ![
          source.title,
          source.publisher,
          source.note,
          source.tags.join(" "),
        ]
          .join(" ")
          .toLowerCase()
          .includes(keyword)
      ) {
        return false;
      }
      return true;
    });
  }, [query, type]);

  const counts = {
    all: SOURCES.length,
    面经题库: SOURCES.filter((source) => source.type === "面经题库").length,
    系统设计: SOURCES.filter((source) => source.type === "系统设计").length,
    官方文档: SOURCES.filter((source) => source.type === "官方文档").length,
    经典论文: SOURCES.filter((source) => source.type === "经典论文").length,
  };

  return (
    <section id="sources" className="content-section sources-section">
      <div className="section-wrap">
        <SectionHeading
          index="05"
          eyebrow="SOURCE LIBRARY"
          title="每个结论，都尽量回到公开出处"
          description="资料库混合了中文面经、系统设计指南、官方文档与经典论文。链接已核验，学习时优先看一手材料与明确给出假设的内容。"
          aside={
            <div className="verified-badge">
              <CheckCircle2 size={18} />
              <span>
                链接核验
                <br />
                <strong>{REPORT_STATS.checked}</strong>
              </span>
            </div>
          }
        />

        <div className="source-controls">
          <div
            className="source-tabs"
            role="group"
            aria-label="按来源类型筛选"
          >
            {(
              ["all", "面经题库", "系统设计", "官方文档", "经典论文"] as const
            ).map((item) => (
              <button
                key={item}
                type="button"
                className={type === item ? "is-active" : ""}
                aria-pressed={type === item}
                onClick={() => setType(item)}
              >
                {item === "all" ? "全部来源" : item}
                <span>{counts[item]}</span>
              </button>
            ))}
          </div>
          <label className="search-field source-search">
            <Search size={17} />
            <span className="sr-only">搜索来源</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索来源、机构或主题…"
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
        </div>

        <div className="source-list">
          {filtered.map((source) => (
            <SourceRow
              key={source.id}
              source={source}
              index={SOURCES.indexOf(source) + 1}
            />
          ))}
          {filtered.length === 0 && (
            <div className="source-empty">
              <Library size={28} />
              <strong>没有匹配的来源</strong>
              <p>试试“vLLM”“量化”“CUDA”或清空筛选。</p>
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setType("all");
                }}
              >
                重置筛选
              </button>
            </div>
          )}
        </div>

        <div className="method-note">
          <div className="method-note__head">
            <span>HOW THIS ATLAS WAS BUILT</span>
            <h3>从“全网收集”到“可用知识”，中间做三步</h3>
          </div>
          <div className="method-steps">
            <div>
              <span>01 / COLLECT</span>
              <strong>采集公开信号</strong>
              <p>
                聚合 GitHub 面经仓库、系统设计指南、官方文档与论文；只保留可公开访问、可追溯的链接。
              </p>
            </div>
            <div>
              <span>02 / NORMALIZE</span>
              <strong>按机制重新归类</strong>
              <p>
                不按原作者标题堆目录，而是统一映射到 GPU、显存、训练、推理、量化、平台、网络与系统设计八域。
              </p>
            </div>
            <div>
              <span>03 / VALIDATE</span>
              <strong>交叉核对并保留边界</strong>
              <p>
                机制题用官方文档与论文校准；公司风格明确标注“公开面经归纳”，不把社区样本包装成官方标准。
              </p>
            </div>
          </div>
          <p className="method-disclaimer">
            说明：站内答案是为面试表达重新组织的学习稿，不是对原资料的逐字转载。架构、性能数字和流程会随模型、版本与集群变化；真正作答时先声明你的假设，再用最新文档验证。
          </p>
        </div>
      </div>
    </section>
  );
}

function SourceRow({
  source,
  index,
}: {
  source: SourceItem;
  index: number;
}) {
  return (
    <a
      className="source-row"
      href={source.url}
      target="_blank"
      rel="noreferrer"
    >
      <span className="source-number">
        {String(index).padStart(2, "0")}
      </span>
      <span className="source-type" data-type={source.type}>
        {source.type}
      </span>
      <span className="source-main">
        <span className="source-title-line">
          <strong>{source.title}</strong>
          <small>
            {source.publisher} · {source.language}
          </small>
        </span>
        <span className="source-note">{source.note}</span>
        <span className="source-use">
          <b>怎么用</b>
          {source.use}
        </span>
      </span>
      <span className="source-tags">
        {source.tags.slice(0, 4).map((tag) => (
          <span key={tag}>{tag}</span>
        ))}
      </span>
      <span className="source-action">
        <span>打开来源</span>
        <ArrowUpRight size={18} />
      </span>
    </a>
  );
}
