import type { ProgressState } from "../types";

export const PROGRESS_STORAGE_KEY = "ai-infra-atlas-progress-v1";
export const THEME_STORAGE_KEY = "ai-infra-atlas-theme";
export const PROGRESS_SCHEMA_VERSION = 2;

export const EMPTY_PROGRESS: ProgressState = {
  mastered: [],
  bookmarks: [],
  roadmap: [],
};

type StorageLike = Pick<Storage, "getItem" | "setItem">;

export function sanitizeIds(value: unknown, validIds: ReadonlySet<string>) {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(
      value.filter(
        (item): item is string =>
          typeof item === "string" && validIds.has(item),
      ),
    ),
  ];
}

export function sanitizeProgress(
  value: unknown,
  validQuestionIds: ReadonlySet<string>,
  validRoadmapIds: ReadonlySet<string>,
): ProgressState {
  const raw =
    typeof value === "object" && value !== null
      ? (value as Record<string, unknown>)
      : {};
  return {
    mastered: sanitizeIds(raw.mastered, validQuestionIds),
    bookmarks: sanitizeIds(raw.bookmarks, validQuestionIds),
    roadmap: sanitizeIds(raw.roadmap, validRoadmapIds),
  };
}

export function parseProgress(
  raw: string | null,
  validQuestionIds: ReadonlySet<string>,
  validRoadmapIds: ReadonlySet<string>,
): ProgressState {
  if (!raw) return EMPTY_PROGRESS;
  try {
    return sanitizeProgress(
      JSON.parse(raw) as unknown,
      validQuestionIds,
      validRoadmapIds,
    );
  } catch {
    return EMPTY_PROGRESS;
  }
}

export function serializeProgress(progress: ProgressState) {
  return JSON.stringify({
    version: PROGRESS_SCHEMA_VERSION,
    mastered: progress.mastered,
    bookmarks: progress.bookmarks,
    roadmap: progress.roadmap,
  });
}

export function clampPercent(value: number, total: number) {
  if (!Number.isFinite(value) || !Number.isFinite(total) || total <= 0) {
    return 0;
  }
  return Math.min(100, Math.max(0, Math.round((value / total) * 100)));
}

export function readStorage(storage: StorageLike, key: string) {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(
  storage: StorageLike,
  key: string,
  value: string,
) {
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function getBrowserStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
