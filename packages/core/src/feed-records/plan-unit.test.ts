import { expect, test } from "vitest";

import { planUnit } from "./plan-unit.ts";

const units = [
  { id: "a", name: "Music school" },
  { id: "b", name: "Choir" },
  { id: "c", name: "Choir" },
];

test.each([
  ["MUSIC SCHOOL", null, { kind: "link", unitId: "a" }],
  ["Library", "LIB", { kind: "create", name: "Library" }],
  [null, "LIB", { kind: "create", name: "LIB" }],
  ["info@example.org", "LIB", { kind: "create", name: "LIB" }],
  ["Choir", null, { kind: "open" }],
  ["info@example.org", null, { kind: "open" }],
  [null, null, { kind: "open" }],
  ["?", null, { kind: "open" }],
])("%o with %o", (name, shortName, expected) => {
  expect(planUnit({ name, shortName }, units)).toEqual(expected);
});
