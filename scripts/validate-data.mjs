import { MODULES } from "../src/data/curriculum.ts";
import { QUESTIONS } from "../src/data/questions.ts";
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

if (errors.length > 0) {
  console.error(`Data validation failed with ${errors.length} issue(s):`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(
  `Data OK: ${MODULES.length} modules, ${QUESTIONS.length} questions, ${SOURCES.length} sources.`,
);
