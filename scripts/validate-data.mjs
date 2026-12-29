import { readFileSync } from "node:fs";
import { MODULES } from "../src/data/curriculum.ts";
import { QUESTIONS } from "../src/data/questions.ts";
import { ROADMAP } from "../src/data/roadmap.ts";
import { SOURCES } from "../src/data/sources.ts";

const errors = [];

function assert(condition, message) {
  if (!condition) errors.push(message);
}

function duplicates(values) {
  return values.filter((value, index) => values.indexOf(value) !== index);
}

const moduleIds = new Set(MODULES.map((module) => module.id));
const sourceIds = new Set(SOURCES.map((source) => source.id));
const questionIds = QUESTIONS.map((question) => question.id);
const sourceIdList = SOURCES.map((source) => source.id);
const moduleIdList = MODULES.map((module) => module.id);

assert(MODULES.length === 8, `Expected 8 modules, received ${MODULES.length}`);
assert(QUESTIONS.length === 42, `Expected 42 questions, received ${QUESTIONS.length}`);
assert(SOURCES.length === 28, `Expected 28 sources, received ${SOURCES.length}`);
assert(ROADMAP.length === 4, `Expected 4 roadmap weeks, received ${ROADMAP.length}`);

for (const id of duplicates(moduleIdList)) errors.push(`Duplicate module id: ${id}`);
for (const id of duplicates(questionIds)) errors.push(`Duplicate question id: ${id}`);
for (const id of duplicates(sourceIdList)) errors.push(`Duplicate source id: ${id}`);

for (const module of MODULES) {
  assert(module.mustKnow.length >= 3, `Module ${module.id} needs at least 3 mustKnow items`);
  assert(module.signal >= 0 && module.signal <= 100, `Module ${module.id} has invalid signal`);
}

for (const question of QUESTIONS) {
  assert(moduleIds.has(question.module), `Question ${question.id} uses unknown module ${question.module}`);
  assert(question.points.length >= 3, `Question ${question.id} needs at least 3 answer points`);
  assert(question.sourceIds.length >= 2, `Question ${question.id} needs at least 2 sources`);
  assert(question.frequency >= 0 && question.frequency <= 100, `Question ${question.id} has invalid frequency`);
  for (const sourceId of question.sourceIds) {
    assert(sourceIds.has(sourceId), `Question ${question.id} references unknown source ${sourceId}`);
  }
}

for (const source of SOURCES) {
  assert(source.url.startsWith("https://"), `Source ${source.id} must use HTTPS`);
  assert(source.tags.length >= 2, `Source ${source.id} needs at least 2 tags`);
}

const chapterIds = [];
for (const [weekIndex, week] of ROADMAP.entries()) {
  assert(week.chapters.length === 10, `Roadmap ${week.id} expected 10 chapters, received ${week.chapters.length}`);
  for (const [chapterIndex, chapter] of week.chapters.entries()) {
    chapterIds.push(`${week.id}:${chapter.id}`);
    assert(
      chapter.index === `${weekIndex + 1}.${chapterIndex + 1}`,
      `Chapter ${chapter.id} expected index ${weekIndex + 1}.${chapterIndex + 1}, received ${chapter.index}`,
    );
    assert(chapter.readings.length >= 2, `Chapter ${chapter.id} needs at least 2 readings`);
    assert(Boolean(chapter.formula || chapter.table), `Chapter ${chapter.id} needs a formula or table`);
    assert(chapter.interview.question.length > 8, `Chapter ${chapter.id} needs an interview question`);
    assert(chapter.interview.answer.length > 30, `Chapter ${chapter.id} needs a detailed interview answer`);
    assert(chapter.pitfall.length > 20, `Chapter ${chapter.id} needs a detailed pitfall`);
    assert(chapter.sourceIds.length >= 2, `Chapter ${chapter.id} needs at least 2 sources`);
    for (const sourceId of chapter.sourceIds) {
      assert(sourceIds.has(sourceId), `Chapter ${chapter.id} references unknown source ${sourceId}`);
    }
  }
}

for (const id of duplicates(chapterIds)) errors.push(`Duplicate roadmap chapter id: ${id}`);
assert(chapterIds.length === 40, `Expected 40 roadmap chapters, received ${chapterIds.length}`);

const curatedText = [
  readFileSync(new URL("../src/data/roadmap.ts", import.meta.url), "utf8"),
  readFileSync(new URL("../src/data/questions.ts", import.meta.url), "utf8"),
].join("\n");

const forbiddenPhrases = [
  "静态训练状态约 80GB/卡",
  "算术强度约 2 FLOPs/Byte",
  "I 接近 1 FLOP/Byte",
  "Larger prompt 提高 Prefill 效率",
  "每轮平均接受 token 数 ÷ 每轮总成本",
  "期间总资源成本 ÷ 满足质量与 SLO 的有效请求 / 有效训练步",
];
for (const phrase of forbiddenPhrases) {
  assert(!curatedText.includes(phrase), `Curated content regressed to: ${phrase}`);
}

const requiredPhrases = [
  "约 17.5–21.9GB/卡",
  "I=2/bytes FLOPs/Byte",
  "D_data = D_fw / E",
  "T_target_single_token / T_round(draft + verify)",
  "推理 Unit Cost",
];
for (const phrase of requiredPhrases) {
  assert(curatedText.includes(phrase), `Curated content is missing corrected phrase: ${phrase}`);
}

if (errors.length > 0) {
  console.error(`Data validation failed with ${errors.length} issue(s):`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(
  `Data OK: ${MODULES.length} modules, ${QUESTIONS.length} questions, ${SOURCES.length} sources, ${chapterIds.length} roadmap chapters.`,
);
