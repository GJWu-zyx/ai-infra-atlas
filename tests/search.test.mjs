import test from "node:test";
import assert from "node:assert/strict";
import { MODULES } from "../src/data/curriculum.ts";
import { QUESTIONS } from "../src/data/questions.ts";
import { ROADMAP } from "../src/data/roadmap.ts";
import { SOURCES } from "../src/data/sources.ts";
import { buildSearchIndex, searchEntries } from "../src/lib/search.ts";

const entries = buildSearchIndex({
  questions: QUESTIONS,
  modules: MODULES,
  sources: SOURCES,
  roadmap: ROADMAP,
  masteredIds: new Set(),
});

test("RoPE finds both the lesson and the KV Cache question body", () => {
  const results = searchEntries(entries, "RoPE", 10);
  const ids = results.map((entry) => entry.id);

  assert.ok(ids.includes("l:week-1:position-encoding"));
  assert.ok(ids.includes("q:kv-cache"));
  assert.equal(results[0].id, "l:week-1:position-encoding");
});

test("lesson body terms are searchable", () => {
  const results = searchEntries(entries, "FinOps", 10);
  assert.ok(results.some((entry) => entry.id === "l:week-4:finops-cost"));
});

test("empty queries still return popular questions only", () => {
  const results = searchEntries(entries, "", 10);
  assert.equal(results.length, 7);
  assert.ok(results.every((entry) => entry.kind === "question"));
});

test("multi-term queries use AND matching", () => {
  const results = searchEntries(entries, "RoPE ALiBi", 10);
  assert.ok(results.some((entry) => entry.id === "l:week-1:position-encoding"));
});
