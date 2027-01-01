import { describe, expect, test } from "vitest";

import type { Recurrence } from "../events/source-event.ts";
import {
  applyCorrections,
  type CorrectableValues,
  type CorrectionContext,
  type Correction,
  hasSourceChanged,
  isSameValue,
  withSeriesCorrections,
} from "./corrections.ts";

const values: CorrectableValues = {
  title: "Concert",
  description: "With a choir",
  location: null,
  url: null,
  organizerName: null,
  categories: ["Music"],
  time: { allDay: true, startsOn: "2027-04-01", endsOn: "2027-04-02", timeZone: "Europe/Berlin" },
  status: "confirmed",
  visibility: "public",
  unitId: "music",
  placeId: null,
};
const weekly: Recurrence = { rules: ["FREQ=WEEKLY"], additional: [], excluded: [] };
const context: CorrectionContext = {
  unitIds: new Set(["music", "city"]),
  placeIds: new Set(["hall", "school"]),
  findPlace: (text) => ({ placeId: text === "School" ? "school" : null }),
};
const apply = (
  corrections: Correction[],
  changes: Partial<CorrectableValues> = {},
  recurrence: Recurrence | null = null,
) => applyCorrections({ values: { ...values, ...changes }, recurrence }, corrections, context);

describe("applying corrections", () => {
  test("replaces only corrected fields and remembers what the sources say", () => {
    const time = { ...values.time, startsOn: "2027-03-31" } as CorrectableValues["time"];
    expect(
      apply([
        { field: "title", value: "Spring concert" },
        { field: "description", value: null },
        { field: "time", value: time },
        { field: "unitId", value: "city" },
      ]),
    ).toEqual({
      values: { ...values, title: "Spring concert", description: null, time, unitId: "city" },
      sourceValues: {
        title: "Concert",
        description: "With a choir",
        time: values.time,
        unitId: "music",
      },
    });
  });

  test("changes nothing without corrections, or if the source says the same", () => {
    expect(apply([])).toEqual({ values, sourceValues: null });
    expect(apply([{ field: "categories", value: ["Music"] }])).toEqual({
      values,
      sourceValues: null,
    });
  });

  test("finds the place of a corrected text, unless the place is corrected too", () => {
    const location: Correction = { field: "location", value: "School" };
    expect(apply([location], { placeId: "hall" }).values.placeId).toBe("school");
    for (const placeId of ["hall", null]) {
      const both = apply([location, { field: "placeId", value: placeId }]);
      expect(both.values).toMatchObject({ location: "School", placeId });
    }
    expect(apply([{ field: "placeId", value: "gone" }], { placeId: "hall" })).toEqual({
      values: { ...values, placeId: "hall" },
      sourceValues: null,
    });
  });

  test("does not move a series", () => {
    const correction: Correction = {
      field: "time",
      value: { ...values.time, timeZone: "UTC" },
    };
    expect(apply([correction], {}, weekly).sourceValues).toBeNull();
    expect(apply([correction]).sourceValues).not.toBeNull();
  });

  test("can hide an event, but not publish a private one", () => {
    expect(apply([{ field: "visibility", value: "private" }]).values.visibility).toBe("private");
    for (const visibility of ["private", "confidential"] as const) {
      const result = apply([{ field: "visibility", value: "public" }], { visibility });
      expect(result.values.visibility).toBe(visibility);
    }
  });

  test("ignores a unit that was deleted, but can take the unit away", () => {
    expect(apply([{ field: "unitId", value: "gone" }]).values.unitId).toBe("music");
    expect(apply([{ field: "unitId", value: null }]).values.unitId).toBeNull();
  });
});

test("a changed occurrence takes over corrections of its series where the sources agree", () => {
  const series: Correction[] = [
    { field: "title", value: "Choir" },
    { field: "location", value: "Town hall" },
    { field: "status", value: "cancelled" },
    { field: "time", value: values.time },
  ];
  const own: Correction = { field: "location", value: "Church" };
  const occurrence = { ...values, title: "Concert outside" };
  expect(
    withSeriesCorrections(
      { values: occurrence, corrections: [own] },
      { values, corrections: series },
    ),
  ).toEqual([own, { field: "status", value: "cancelled" }]);
});

describe("a changed source", () => {
  const correction = { field: "title", sourceValue: "Concert" } as const;
  test.each([
    ["says the same as before", { title: "Concert" }, false],
    ["says something else", { title: "Concert tonight" }, true],
    ["says nothing any more", { title: null }, true],
    ["says what the editor wrote, so the correction has no effect", null, false],
  ])("%s", (_, sourceValues, expected) => {
    expect(hasSourceChanged(correction, sourceValues)).toBe(expected);
  });
});

test.each([
  [{ a: 1, b: [null, "x"] }, { b: [null, "x"], a: 1 }, true],
  [{ a: 1 }, { a: 1, b: 2 }, false],
  [{ a: 1 }, { b: 1 }, false],
  [["a", "b"], ["b", "a"], false],
  [[], {}, false],
  [null, {}, false],
  ["a", "a", true],
])("compares %j with %j", (a, b, expected) => {
  expect(isSameValue(a, b)).toBe(expected);
});
