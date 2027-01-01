import type { OrgUnit } from "@calmeleon/db";
import { expect, test } from "vitest";

import { unitLabels } from "./unit-labels.ts";

const unit = (id: string, name: string, parentId: string | null): OrgUnit => ({
  id,
  name,
  parentId,
  slug: id,
  createdAt: new Date(0),
  updatedAt: new Date(0),
});

test("units are named by their path and sorted by it", () => {
  const labels = unitLabels([
    unit("choir", "Chor", "music"),
    unit("parish", "Ärztekammer", null),
    unit("music", "Musikschule", "city"),
    unit("city", "Stadt", null),
  ]);

  expect([...labels]).toEqual([
    ["parish", "Ärztekammer"],
    ["city", "Stadt"],
    ["music", "Stadt › Musikschule"],
    ["choir", "Stadt › Musikschule › Chor"],
  ]);
});
