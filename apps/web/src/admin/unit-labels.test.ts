import type { OrgUnit } from "@calmeleon/db";
import { expect, test } from "vitest";

import { unitLabels, unitPathLabels } from "./unit-labels.ts";

const unit = (id: string, name: string, parentId: string | null): OrgUnit => ({
  id,
  name,
  parentId,
  slug: id,
  createdAt: new Date(0),
  updatedAt: new Date(0),
});

const units = [
  unit("choir", "Chor", "music"),
  unit("parish", "Ärztekammer", null),
  unit("music", "Musikschule", "city"),
  unit("city", "Stadt", null),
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
