import { readFileSync } from "node:fs";

import { wcagContrast } from "culori";
import { expect, test } from "vitest";

const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");
const colours = new Map(
  [...css.matchAll(/(--[\w-]+): (#[0-9a-f]{6});/g)].map(([, name, value]) => [name, value]),
);

function colour(name: string): string {
  const value = colours.get(name);
  if (value === undefined) throw new Error(`${name} is not written as #rrggbb in globals.css`);
  return value;
}

const white = "#ffffff";

// WCAG 2.2 AA: 4.5 for text, 3 for symbols and controls.
test.each([
  ["--foreground", colour("--background"), 4.5],
  ["--muted", colour("--background"), 4.5],
  ["--muted", colour("--surface-tertiary"), 4.5],
  ["--danger", colour("--background"), 4.5],
  ["--accent", white, 4.5],
  ["--accent-hover", white, 4.5],
  ["--danger", white, 4.5],
  ["--danger-hover", white, 4.5],
  ["--accent", colour("--background"), 3],
])("%s on %s has a contrast of at least %d", (name, background, least) => {
  expect(wcagContrast(colour(name), background)).toBeGreaterThanOrEqual(least);
});
