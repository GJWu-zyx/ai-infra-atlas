import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  GraduationCap,
  LayoutDashboard,
  Moon,
  Network,
  RadioTower,
  Route,
  Search,
  Shuffle,
  Sun,
  type LucideIcon,
} from "lucide-react";
import type { CSSProperties } from "react";
import {
  REPORT_STATS,
} from "../data/curriculum";
import { ROADMAP } from "../data/roadmap";
import { QUESTIONS } from "../data/questions";
import { MODULES } from "../data/curriculum";
import { SOURCES } from "../data/sources";

export type Theme = "light" | "dark";

export const NAV_ITEMS: { id: string; label: string; icon: LucideIcon }[] = [
  { id: "overview", label: "总览", icon: LayoutDashboard },
  { id: "roadmap", label: "路线", icon: Route },
  { id: "atlas", label: "图谱", icon: Network },
  { id: "questions", label: "题库", icon: GraduationCap },
  { id: "radar", label: "面经", icon: RadioTower },
  { id: "sources", label: "来源", icon: BookOpen },
];

interface HeaderProps {
  theme: Theme;
  activeSection: string;
  completedQuestions: number;
  overallPercent: number;
  onToggleTheme: () => void;
  onOpenPalette: (trigger: HTMLElement) => void;
  onNavigate: (id: string) => void;
}

export function Header({
  theme,
  activeSection,
  completedQuestions,
  overallPercent,
  onToggleTheme,
  onOpenPalette,
  onNavigate,
}: HeaderProps) {
  return (
    <header className="site-header">
      <div className="header-inner">
        <button className="brand" type="button" onClick={() => onNavigate("overview")}>
          <span className="brand-mark" aria-hidden="true">
            <span>IA</span>
            <i />
          </span>
          <span className="brand-copy">
            <strong>INFRA ATLAS</strong>
            <small>AI Infra 面试图谱</small>
          </span>
        </button>

        <nav className="desktop-nav" aria-label="主导航">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={activeSection === item.id ? "is-active" : ""}
              aria-current={activeSection === item.id ? "page" : undefined}
              onClick={() => onNavigate(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="header-actions">
          <button className="progress-pill" type="button" onClick={() => onNavigate("questions")}>
            <span
              className="progress-ring"
              style={{ "--ring": `${overallPercent * 3.6}deg` } as CSSProperties}
            >
              <span>{overallPercent}</span>
            </span>
            <span className="progress-copy">
              <strong>{completedQuestions}/{QUESTIONS.length}</strong>
              <small>已掌握</small>
            </span>
          </button>
          <button
            className="icon-button search-trigger"
            type="button"
            onClick={(event) => onOpenPalette(event.currentTarget)}
            aria-label="打开全站搜索"
          >
            <Search size={18} />
            <span>搜索</span>
            <kbd>⌘ K</kbd>
          </button>
          <button
            className="icon-button"
            type="button"
            onClick={onToggleTheme}
            aria-label="切换深浅色"
          >
            {theme === "light" ? <Moon size={18} /> : <Sun size={18} />}
          </button>
        </div>
      </div>
    </header>
  );
}

interface HeroProps {
  completedQuestions: number;
  overallPercent: number;
  onRandom: () => void;
  onNavigate: (id: string) => void;
}

export function Hero({
  completedQuestions,
  overallPercent,
  onRandom,
  onNavigate,
}: HeroProps) {
  return (
    <section id="overview" className="hero-section">
      <div className="hero-grid">
        <div className="hero-copy">
          <div className="eyebrow">
            <span>FIELD GUIDE / 2026.12</span>
            <span>面向推理 · 训练 · 算子 · 平台</span>
          </div>
          <h1>
            把散落的面经，
            <br />
            炼成 <span>AI Infra</span> 的系统能力。
          </h1>
          <p className="hero-lead">
            从 181 份公开面经与 28 个一手来源中提取高频信号，再用知识图谱、闪卡题库和 4 周路线把“看过”变成“讲得清、算得出、做得到”。
          </p>
          <div className="hero-actions">
            <button className="button button--primary" type="button" onClick={onRandom}>
              <Shuffle size={18} />
              随机抽一题
              <ArrowRight size={18} />
            </button>
            <button
              className="button button--ghost"
              type="button"
              onClick={() => onNavigate("roadmap")}
            >
              <Route size={18} />
              查看 4 周路线
            </button>
          </div>
          <div className="hero-proof">
            <div
              className="progress-track hero-progress"
              aria-label={`总进度 ${overallPercent}%`}
            >
              <span style={{ width: `${overallPercent}%` }} />
            </div>
            <p>
              当前学习进度 <strong>{overallPercent}%</strong>，已掌握 {completedQuestions} /{" "}
              {QUESTIONS.length} 道题。进度保存在本机浏览器。
            </p>
          </div>
        </div>

        <aside className="signal-console" aria-label="面经关键词信号">
          <div className="console-head">
            <div>
              <span className="console-kicker">INTERVIEW SIGNAL</span>
              <strong>关键词命中率</strong>
            </div>
            <span className="live-badge">
              <i />
              181 REPORTS
            </span>
          </div>
          <div className="console-bars">
            {REPORT_STATS.signals.slice(0, 8).map((signal, index) => (
              <div className="console-bar-row" key={signal.label}>
                <span className="console-rank">{String(index + 1).padStart(2, "0")}</span>
                <span className="console-label">{signal.label}</span>
                <span className="console-track">
                  <i style={{ width: `${signal.value}%` }} />
                </span>
                <strong>{signal.value}%</strong>
              </div>
            ))}
          </div>
          <div className="console-foot">
            <span>样本：AIInfraGuide 公开面经</span>
            <span>口径：文档级关键词命中</span>
          </div>
          <div className="console-corner" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </div>
        </aside>
      </div>

      <div className="hero-metrics">
        <Metric value={String(REPORT_STATS.reports)} unit="份" label="公开面经样本" />
        <Metric value={String(QUESTIONS.length)} unit="题" label="精选闪卡与追问" />
        <Metric value={String(MODULES.length)} unit="域" label="完整知识模块" />
        <Metric value={String(SOURCES.length)} unit="个" label="已核验公开来源" />
        <Metric value={String(ROADMAP.length)} unit="周" label="从地基到模拟面试" />
      </div>
    </section>
  );
}

function Metric({ value, unit, label }: { value: string; unit: string; label: string }) {
  return (
    <div className="hero-metric">
      <strong>{value}</strong>
      <span>{unit}</span>
      <small>{label}</small>
    </div>
  );
}

export const TOTAL_ROADMAP_CHAPTERS = ROADMAP.reduce(
  (sum, week) => sum + week.chapters.length,
  0,
);

interface OverviewBandProps {
  completedQuestions: number;
  completedRoadmap: number;
  onNavigate: (id: string) => void;
}

export function OverviewBand({
  completedQuestions,
  completedRoadmap,
  onNavigate,
}: OverviewBandProps) {
  const items: {
    target: string;
    icon: LucideIcon;
    kicker: string;
    title: string;
    text: string;
  }[] = [
    {
      target: "roadmap",
      icon: Route,
      kicker: "01 / ROADMAP",
      title: "四周学习路线",
      text: `${completedRoadmap}/${TOTAL_ROADMAP_CHAPTERS} 节讲义已读`,
    },
    {
      target: "atlas",
      icon: Network,
      kicker: "02 / KNOWLEDGE",
      title: "八大知识域",
      text: "从 GPU 到系统设计",
    },
    {
      target: "questions",
      icon: GraduationCap,
      kicker: "03 / PRACTICE",
      title: "42 道高频闪卡",
      text: `${completedQuestions}/42 已标记掌握`,
    },
    {
      target: "radar",
      icon: RadioTower,
      kicker: "04 / SIGNAL",
      title: "面经雷达",
      text: "181 份样本 · 9 类团队",
    },
  ];

  return (
    <section className="overview-band" aria-label="学习工作台入口">
      <div className="overview-band__inner">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button key={item.target} type="button" onClick={() => onNavigate(item.target)}>
              <span className="band-icon">
                <Icon size={20} />
              </span>
              <span className="band-copy">
                <small>{item.kicker}</small>
                <strong>{item.title}</strong>
                <span>{item.text}</span>
              </span>
              <ArrowUpRight size={18} />
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function MobileNav({
  activeSection,
  onNavigate,
}: {
  activeSection: string;
  onNavigate: (id: string) => void;
}) {
  const items = NAV_ITEMS.filter((item) =>
    ["overview", "roadmap", "questions", "radar", "sources"].includes(item.id),
  );
  return (
    <nav className="mobile-nav" aria-label="移动端导航">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            className={activeSection === item.id ? "is-active" : ""}
            aria-current={activeSection === item.id ? "page" : undefined}
            onClick={() => onNavigate(item.id)}
          >
            <Icon size={19} />
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
