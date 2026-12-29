import type {
  KnowledgeModule,
  Question,
  RoadmapWeek,
  SourceItem,
} from "../types";

export type SearchKind = "question" | "module" | "source" | "lesson";

export interface SearchEntry {
  id: string;
  kind: SearchKind;
  refId: string;
  parentId?: string;
  title: string;
  subtitle: string;
  meta: string;
  haystack: string;
  baseScore: number;
}

interface SearchIndexInput {
  questions: Question[];
  modules: KnowledgeModule[];
  sources: SourceItem[];
  roadmap: RoadmapWeek[];
  masteredIds: ReadonlySet<string>;
}

function normalize(value: string) {
  return value.toLocaleLowerCase().normalize("NFKC");
}

export function buildSearchIndex({
  questions,
  modules,
  sources,
  roadmap,
  masteredIds,
}: SearchIndexInput): SearchEntry[] {
  const moduleNames = new Map(modules.map((module) => [module.id, module.title]));

  const questionEntries: SearchEntry[] = questions.map((question) => ({
    id: `q:${question.id}`,
    kind: "question",
    refId: question.id,
    title: question.title,
    subtitle: `${moduleNames.get(question.module) ?? question.module} · ${question.tags
      .slice(0, 3)
      .join(" / ")}`,
    meta: masteredIds.has(question.id) ? "已掌握" : "题目",
    haystack: normalize(
      [
        question.title,
        question.answer,
        question.points.join(" "),
        question.followUp,
        question.pitfall,
        question.formula ?? "",
        question.tags.join(" "),
        moduleNames.get(question.module) ?? "",
      ].join(" "),
    ),
    baseScore: question.frequency / 100,
  }));

  const moduleEntries: SearchEntry[] = modules.map((module) => ({
    id: `m:${module.id}`,
    kind: "module",
    refId: module.id,
    title: module.title,
    subtitle: `${module.en} · ${module.summary}`,
    meta: "知识域",
    haystack: normalize(
      [
        module.title,
        module.en,
        module.summary,
        module.mustKnow.join(" "),
        module.mentalModel,
        module.interviewAngle,
      ].join(" "),
    ),
    baseScore: module.signal / 100,
  }));

  const sourceEntries: SearchEntry[] = sources.map((source) => ({
    id: `s:${source.id}`,
    kind: "source",
    refId: source.id,
    title: source.title,
    subtitle: `${source.publisher} · ${source.tags.slice(0, 3).join(" / ")}`,
    meta: source.type,
    haystack: normalize(
      [
        source.title,
        source.publisher,
        source.note,
        source.use,
        source.tags.join(" "),
        source.type,
      ].join(" "),
    ),
    baseScore: 0.45,
  }));

  const lessonEntries: SearchEntry[] = roadmap.flatMap((week) =>
    week.chapters.map((chapter) => ({
      id: `l:${week.id}:${chapter.id}`,
      kind: "lesson" as const,
      refId: chapter.id,
      parentId: week.id,
      title: chapter.title,
      subtitle: `${week.week} · ${chapter.index} · ${week.theme}`,
      meta: "讲义",
      haystack: normalize(
        [
          chapter.index,
          chapter.title,
          chapter.summary,
          ...chapter.readings.flatMap((reading) => [
            reading.heading,
            reading.body,
            ...(reading.bullets ?? []),
          ]),
          chapter.formula?.label ?? "",
          chapter.formula?.expression ?? "",
          chapter.formula?.note ?? "",
          chapter.table?.title ?? "",
          ...(chapter.table?.rows.flat() ?? []),
          chapter.interview.question,
          chapter.interview.answer,
          chapter.pitfall,
          chapter.takeaway,
          week.theme,
        ].join(" "),
      ),
      baseScore: 0.8,
    })),
  );

  return [
    ...questionEntries,
    ...lessonEntries,
    ...moduleEntries,
    ...sourceEntries,
  ];
}

export function searchEntries(
  entries: SearchEntry[],
  rawQuery: string,
  limit = 10,
) {
  const query = normalize(rawQuery.trim());
  if (!query) {
    return entries
      .filter((entry) => entry.kind === "question")
      .sort((a, b) => b.baseScore - a.baseScore)
      .slice(0, Math.min(limit, 7));
  }

  const terms = query.split(/\s+/).filter(Boolean);
  return entries
    .filter((entry) => terms.every((term) => entry.haystack.includes(term)))
    .map((entry) => {
      const title = normalize(entry.title);
      const subtitle = normalize(entry.subtitle);
      let score = entry.baseScore;
      if (title === query) score += 120;
      else if (title.startsWith(query)) score += 80;
      else if (title.includes(query)) score += 50;
      if (subtitle.includes(query)) score += 12;
      score += terms.reduce(
        (sum, term) => sum + (entry.haystack.split(term).length - 1 > 3 ? 3 : 1),
        0,
      );
      return { entry, score };
    })
    .sort((a, b) => b.score - a.score || b.entry.baseScore - a.entry.baseScore)
    .slice(0, limit)
    .map(({ entry }) => entry);
}
