import { expect, test } from "vitest";

import { unitRow } from "../../test/support/rows.ts";
import { unitLabels, unitPathLabels } from "./unit-labels.ts";

const units = [
  unitRow("choir", "Chor", "music"),
  unitRow("parish", "Ärztekammer", null),
  unitRow("music", "Musikschule", "city"),
  unitRow("city", "Stadt", null),
];

test("units are named by their path and sorted by it", () => {
  expect([...unitLabels(units)]).toEqual([
    ["parish", "Ärztekammer"],
    ["city", "Stadt"],
    ["music", "Stadt › Musikschule"],
    ["choir", "Stadt › Musikschule › Chor"],
  ]);
});

test("the same names are available by the path that rules use", () => {
  expect([...unitPathLabels(units)]).toEqual([
    ["parish", "Ärztekammer"],
    ["city", "Stadt"],
    ["city/music", "Stadt › Musikschule"],
    ["city/music/choir", "Stadt › Musikschule › Chor"],
  ]);
});
