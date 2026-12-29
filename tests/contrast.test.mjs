import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(
  new URL("../src/styles.css", import.meta.url),
  "utf8",
);

function variables(block) {
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map(
      ([, name, value]) => [name, value],
    ),
  );
}

function luminance(hex) {
  const channels = hex
    .slice(1)
    .match(/\w\w/g)
    .map((value) => Number.parseInt(value, 16) / 255)
    .map((value) =>
      value <= 0.04045
        ? value / 12.92
        : ((value + 0.055) / 1.055) ** 2.4,
    );
  return (
    0.2126 * channels[0] +
    0.7152 * channels[1] +
    0.0722 * channels[2]
  );
}

function contrast(foreground, background) {
  const a = luminance(foreground);
  const b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const light = variables(css.match(/:root\s*\{([\s\S]*?)\n\}/)[1]);
const dark = variables(
  css.match(/:root\[data-theme="dark"\]\s*\{([\s\S]*?)\n\}/)[1],
);

for (const [themeName, theme] of [
  ["light", light],
  ["dark", dark],
]) {
  test(`${themeName} theme primary and completed controls meet WCAG AA`, () => {
    assert.ok(
      contrast(theme.accent, theme["accent-contrast"]) >= 4.5,
      `${themeName} primary contrast is too low`,
    );
    assert.ok(
      contrast(theme["success-bg"], theme["success-ink"]) >= 4.5,
      `${themeName} completed-state contrast is too low`,
    );
  });
}
