import { readFileSync } from "node:fs";

import { expect, test } from "vitest";

import { parseRuleSetYaml } from "../packages/core/src/index.ts";

const text = readFileSync(new URL("../docs/rules.md", import.meta.url), "utf8");
const examples = Array.from(text.matchAll(/```yaml\n(.*?)```/gs), ([, yaml = ""]) =>
  yaml.startsWith("version:") ? yaml : `version: 1\n${yaml}`,
);

test("the examples in docs/rules.md are valid rule sets", () => {
  const units = ["example-org", "example-org/economics", "example-org/music"];
  expect(examples.length).toBeGreaterThanOrEqual(2);
  for (const example of examples) {
    expect(parseRuleSetYaml(example, { units })).toMatchObject({ ok: true });
  }
});
