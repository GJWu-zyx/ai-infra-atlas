import test from "node:test";
import assert from "node:assert/strict";
import {
  clampPercent,
  parseProgress,
  sanitizeProgress,
  serializeProgress,
  writeStorage,
} from "../src/lib/progress.ts";

const questions = new Set(["q1", "q2"]);
const roadmap = new Set(["week-1:c1"]);

test("sanitizeProgress removes forged, duplicate and non-string ids", () => {
  const progress = sanitizeProgress(
    {
      mastered: ["q1", "q1", "ghost", 42, null],
      bookmarks: ["q2", "ghost-bookmark"],
      roadmap: ["week-1:c1", "week-1:c1", "week-9:ghost"],
    },
    questions,
    roadmap,
  );

  assert.deepEqual(progress, {
    mastered: ["q1"],
    bookmarks: ["q2"],
    roadmap: ["week-1:c1"],
  });
});

test("parseProgress falls back safely for invalid JSON and old shapes", () => {
  assert.deepEqual(parseProgress("{broken", questions, roadmap), {
    mastered: [],
    bookmarks: [],
    roadmap: [],
  });
  assert.deepEqual(
    parseProgress(
      JSON.stringify({ mastered: "not-an-array", roadmap: ["week-1:c1"] }),
      questions,
      roadmap,
    ),
    {
      mastered: [],
      bookmarks: [],
      roadmap: ["week-1:c1"],
    },
  );
});

test("serialized progress carries a schema version", () => {
  const parsed = JSON.parse(
    serializeProgress({
      mastered: ["q1"],
      bookmarks: [],
      roadmap: ["week-1:c1"],
    }),
  );
  assert.equal(parsed.version, 2);
});

test("percent is clamped and storage failures are swallowed", () => {
  assert.equal(clampPercent(4, 2), 100);
  assert.equal(clampPercent(-2, 4), 0);
  assert.equal(clampPercent(1, 0), 0);

  const brokenStorage = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("quota");
    },
  };
  assert.equal(writeStorage(brokenStorage, "key", "value"), false);
});
