import {
  useEffect,
  useRef,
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
import {
  QuestionBankSection,
  type QuestionStatusFilter,
} from "./components/QuestionBank";
import {
  InterviewRadarSection,
  SourcesSection,
} from "./components/RadarSources";
import { QUESTIONS } from "./data/questions";
import { ROADMAP } from "./data/roadmap";
import { focusElementWithoutScroll, scrollToSection } from "./lib/motion";
import {
  clampPercent,
  EMPTY_PROGRESS,
  getBrowserStorage,
  parseProgress,
  PROGRESS_STORAGE_KEY,
  readStorage,
  serializeProgress,
  THEME_STORAGE_KEY,
  writeStorage,
} from "./lib/progress";
import type {
  Difficulty,
  ModuleId,
  ProgressState,
  Question,
  SourceItem,
} from "./types";

const VALID_QUESTION_IDS = new Set(QUESTIONS.map((question) => question.id));
const VALID_ROADMAP_IDS = new Set(
  ROADMAP.flatMap((week) =>
    week.chapters.map((chapter) => `${week.id}:${chapter.id}`),
  ),
);

function loadProgress(): ProgressState {
  const storage = getBrowserStorage();
  const raw = storage
    ? readStorage(storage, PROGRESS_STORAGE_KEY)
    : null;
  return parseProgress(raw, VALID_QUESTION_IDS, VALID_ROADMAP_IDS);
}

function getInitialTheme(): Theme {
  const storage = getBrowserStorage();
  const saved = storage ? readStorage(storage, THEME_STORAGE_KEY) : null;
  if (saved === "light" || saved === "dark") return saved;
  return typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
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
  const [questionQuery, setQuestionQuery] = useState("");
  const [questionDifficulty, setQuestionDifficulty] = useState<
    Difficulty | "all"
  >("all");
  const [questionStatus, setQuestionStatus] =
    useState<QuestionStatusFilter>("all");
  const [answerOpen, setAnswerOpen] = useState(true);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteOpener, setPaletteOpener] = useState<HTMLElement | null>(null);
  const [roadmapFocusRequest, setRoadmapFocusRequest] = useState<{
    weekId: string;
    chapterId: string;
    nonce: number;
  } | null>(null);
  const focusCleanupRef = useRef<number | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    const storage = getBrowserStorage();
    if (storage) writeStorage(storage, THEME_STORAGE_KEY, theme);
  }, [theme]);

  useEffect(() => {
    const storage = getBrowserStorage();
    if (storage) {
      writeStorage(storage, PROGRESS_STORAGE_KEY, serializeProgress(progress));
    }
  }, [progress]);

  useEffect(() => {
    if (paletteOpen || !paletteOpener) return;
    const opener = paletteOpener;
    const frame = window.requestAnimationFrame(() => {
      opener.focus({ preventScroll: true });
      setPaletteOpener(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [paletteOpen, paletteOpener]);

  useEffect(
    () => () => {
      if (focusCleanupRef.current !== null) {
        window.clearTimeout(focusCleanupRef.current);
      }
    },
    [],
  );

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
        if (paletteOpen) {
          setPaletteOpen(false);
        } else {
          const active = document.activeElement;
          setPaletteOpener(
            active instanceof HTMLElement && active !== document.body
              ? active
              : document.querySelector<HTMLElement>(".search-trigger"),
          );
          setPaletteOpen(true);
        }
      }
      if (event.key === "Escape" && paletteOpen) setPaletteOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [paletteOpen]);

  const completedQuestions = progress.mastered.length;
  const completedRoadmap = progress.roadmap.length;
  const overallPercent = clampPercent(
    completedQuestions + completedRoadmap,
    QUESTIONS.length + TOTAL_ROADMAP_CHAPTERS,
  );

  const scheduleTargetFocus = (selector: string) => {
    if (focusCleanupRef.current !== null) {
      window.clearTimeout(focusCleanupRef.current);
    }
    focusCleanupRef.current = window.setTimeout(() => {
      focusElementWithoutScroll(
        document.querySelector<HTMLElement>(selector),
      );
      focusCleanupRef.current = null;
    }, 60);
  };

  const focusQuestion = (question: Question, openAnswer = true) => {
    setPaletteOpener(null);
    setQuestionQuery("");
    setQuestionDifficulty("all");
    setQuestionStatus("all");
    setQuestionModule(question.module);
    setActiveQuestionId(question.id);
    setAnswerOpen(openAnswer);
    setPaletteOpen(false);
    window.setTimeout(() => {
      scrollToSection("questions");
      scheduleTargetFocus(".question-stage");
    }, 10);
  };

  const focusModule = (moduleId: ModuleId) => {
    setPaletteOpener(null);
    const firstQuestion = QUESTIONS.find(
      (question) => question.module === moduleId,
    );
    setQuestionQuery("");
    setQuestionDifficulty("all");
    setQuestionStatus("all");
    setQuestionModule(moduleId);
    if (firstQuestion) setActiveQuestionId(firstQuestion.id);
    setPaletteOpen(false);
    window.setTimeout(() => {
      scrollToSection("questions");
      scheduleTargetFocus(".question-stage");
    }, 10);
  };

  const focusLesson = (weekId: string, chapterId: string) => {
    setPaletteOpener(null);
    setRoadmapFocusRequest({
      weekId,
      chapterId,
      nonce: Date.now(),
    });
    setPaletteOpen(false);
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
    <>
      <div className="app-shell" inert={paletteOpen}>
        <Header
        theme={theme}
        activeSection={activeSection}
        completedQuestions={completedQuestions}
        overallPercent={overallPercent}
        onToggleTheme={() =>
          setTheme((value) => (value === "light" ? "dark" : "light"))
        }
        onOpenPalette={(trigger) => {
          setPaletteOpener(trigger);
          setPaletteOpen(true);
        }}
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
          focusRequest={roadmapFocusRequest}
        />

        <KnowledgeMapSection onFocusModule={focusModule} />

        <QuestionBankSection
          activeId={activeQuestionId}
          setActiveId={setActiveQuestionId}
          moduleFilter={questionModule}
          setModuleFilter={setQuestionModule}
          query={questionQuery}
          setQuery={setQuestionQuery}
          difficulty={questionDifficulty}
          setDifficulty={setQuestionDifficulty}
          status={questionStatus}
          setStatus={setQuestionStatus}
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
      </div>

      {paletteOpen && (
        <CommandPalette
          progress={progress}
          onClose={() => setPaletteOpen(false)}
          onSelectQuestion={focusQuestion}
          onSelectModule={focusModule}
          onSelectLesson={focusLesson}
          onSelectSource={(source: SourceItem) => {
            window.open(source.url, "_blank", "noopener,noreferrer");
            setPaletteOpen(false);
          }}
        />
      )}
    </>
  );
}

export default App;
