import test from "node:test";
import assert from "node:assert/strict";
import { getTabTargetIndex } from "../src/lib/a11y.ts";
import { scrollBehavior } from "../src/lib/motion.ts";

test("tabs wrap with arrows and support Home/End", () => {
  assert.equal(getTabTargetIndex("ArrowRight", 1, 4), 2);
  assert.equal(getTabTargetIndex("ArrowRight", 3, 4), 0);
  assert.equal(getTabTargetIndex("ArrowLeft", 0, 4), 3);
  assert.equal(getTabTargetIndex("Home", 2, 4), 0);
  assert.equal(getTabTargetIndex("End", 1, 4), 3);
  assert.equal(getTabTargetIndex("Enter", 1, 4), null);
});

test("scroll behavior respects reduced motion", () => {
  assert.equal(scrollBehavior(true), "auto");
  assert.equal(scrollBehavior(false), "smooth");
});
