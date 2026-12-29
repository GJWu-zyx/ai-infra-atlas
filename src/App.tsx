import {
  useEffect,
  useState,
} from "react";
import { CommandPalette, Footer } from "./components/Chrome";
import {
  Header,
  Hero,
  MobileNav,
  NAV_ITEMS,
  OverviewBand,
  TOTAL_ROADMAP_CHAPTERS,
  type Theme,
} from "./components/HeaderHero";
import {
  KnowledgeMapSection,
  RoadmapSection,
} from "./components/LearningSections";
import { QuestionBankSection } from "./components/QuestionBank";
import {
  InterviewRadarSection,
  SourcesSection,
} from "./components/RadarSources";
import { QUESTIONS } from "./data/questions";
import { ROADMAP } from "./data/roadmap";
import type {
  ModuleId,
  ProgressState,
  Question,
  SourceItem,
} from "./types";

const STORAGE_KEY = "ai-infra-atlas-progress-v1";
const THEME_KEY = "ai-infra-atlas-theme";
const EMPTY_PROGRESS: ProgressState = {
  mastered: [],
  bookmarks: [],
  roadmap: [],
};

const VALID_ROADMAP_IDS = new Set(
  ROADMAP.flatMap((week) =>
    week.chapters.map((chapter) => `${week.id}:${chapter.id}`),
  ),
);

function loadProgress(): ProgressState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<ProgressState>;
    return {
      mastered: Array.isArray(parsed.mastered) ? parsed.mastered : [],
      bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [],
      roadmap: Array.isArray(parsed.roadmap)
        ? parsed.roadmap.filter((id) => VALID_ROADMAP_IDS.has(id))
        : [],
    };
  } catch {
    return EMPTY_PROGRESS;
  }
}

function getInitialTheme(): Theme {
  const saved = window.localStorage.getItem(THEME_KEY);
  if (saved === "light" || saved === "dark") return saved;
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function scrollToSection(id: string) {
  document
    .getElementById(id)
    ?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function percent(value: number, total: number) {
  return total === 0 ? 0 : Math.round((value / total) * 100);
}

function App() {
  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  const [progress, setProgress] = useState<ProgressState>(loadProgress);
  const [activeSection, setActiveSection] = useState("overview");
  const [activeQuestionId, setActiveQuestionId] = useState(
    QUESTIONS[0].id,
  );
  const [questionModule, setQuestionModule] = useState<ModuleId | "all">(
    "all",
  );
  const [answerOpen, setAnswerOpen] = useState(true);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    window.localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  }, [progress]);

  useEffect(() => {
    const sections = NAV_ITEMS.map((item) =>
      document.getElementById(item.id),
    ).filter((section): section is HTMLElement => Boolean(section));
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible?.target.id) setActiveSection(visible.target.id);
      },
      { rootMargin: "-22% 0px -62% 0px", threshold: [0.02, 0.15, 0.4] },
    );
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
      if (event.key === "Escape") setPaletteOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const completedQuestions = progress.mastered.length;
  const completedRoadmap = progress.roadmap.length;
  const overallPercent = percent(
    completedQuestions + completedRoadmap,
    QUESTIONS.length + TOTAL_ROADMAP_CHAPTERS,
  );

  const focusQuestion = (question: Question, openAnswer = true) => {
    setQuestionModule(question.module);
    setActiveQuestionId(question.id);
    setAnswerOpen(openAnswer);
    setPaletteOpen(false);
    window.setTimeout(() => scrollToSection("questions"), 10);
  };

  const focusModule = (moduleId: ModuleId) => {
    setQuestionModule(moduleId);
    setPaletteOpen(false);
    window.setTimeout(() => scrollToSection("questions"), 10);
  };

  const handleRandomQuestion = () => {
    const pool = QUESTIONS.filter(
      (question) => !progress.mastered.includes(question.id),
    );
    const candidates = pool.length > 0 ? pool : QUESTIONS;
    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    focusQuestion(picked, false);
  };

  const toggleMastered = (id: string) => {
    setProgress((current) => ({
      ...current,
      mastered: current.mastered.includes(id)
        ? current.mastered.filter((item) => item !== id)
        : [...current.mastered, id],
    }));
  };

  const toggleBookmark = (id: string) => {
    setProgress((current) => ({
      ...current,
      bookmarks: current.bookmarks.includes(id)
        ? current.bookmarks.filter((item) => item !== id)
        : [...current.bookmarks, id],
    }));
  };

  const toggleRoadmapTask = (id: string) => {
    setProgress((current) => ({
      ...current,
      roadmap: current.roadmap.includes(id)
        ? current.roadmap.filter((item) => item !== id)
        : [...current.roadmap, id],
    }));
  };

  const resetProgress = () => {
    setProgress(EMPTY_PROGRESS);
  };

  return (
    <div className="app-shell">
      <Header
        theme={theme}
        activeSection={activeSection}
        completedQuestions={completedQuestions}
        overallPercent={overallPercent}
        onToggleTheme={() =>
          setTheme((value) => (value === "light" ? "dark" : "light"))
        }
        onOpenPalette={() => setPaletteOpen(true)}
        onNavigate={scrollToSection}
      />

      <main>
        <Hero
          completedQuestions={completedQuestions}
          overallPercent={overallPercent}
          onRandom={handleRandomQuestion}
          onNavigate={scrollToSection}
        />

        <OverviewBand
          completedQuestions={completedQuestions}
          completedRoadmap={completedRoadmap}
          onNavigate={scrollToSection}
        />

        <RoadmapSection
          roadmapChecks={progress.roadmap}
          onToggleTask={toggleRoadmapTask}
          totalChapters={TOTAL_ROADMAP_CHAPTERS}
        />

        <KnowledgeMapSection onFocusModule={focusModule} />

        <QuestionBankSection
          activeId={activeQuestionId}
          setActiveId={setActiveQuestionId}
          moduleFilter={questionModule}
          setModuleFilter={setQuestionModule}
          answerOpen={answerOpen}
          setAnswerOpen={setAnswerOpen}
          mastered={progress.mastered}
          bookmarks={progress.bookmarks}
          onToggleMastered={toggleMastered}
          onToggleBookmark={toggleBookmark}
          onRandom={handleRandomQuestion}
        />

        <InterviewRadarSection />

        <SourcesSection />
      </main>

      <Footer
        onNavigate={scrollToSection}
        onReset={resetProgress}
        completedQuestions={completedQuestions}
        completedRoadmap={completedRoadmap}
      />

      <MobileNav
        activeSection={activeSection}
        onNavigate={scrollToSection}
      />

      {paletteOpen && (
        <CommandPalette
          progress={progress}
          onClose={() => setPaletteOpen(false)}
          onSelectQuestion={focusQuestion}
          onSelectModule={focusModule}
          onSelectSource={(source: SourceItem) => {
            window.open(source.url, "_blank", "noopener,noreferrer");
            setPaletteOpen(false);
          }}
        />
      )}
    </div>
  );
}

export default App;
