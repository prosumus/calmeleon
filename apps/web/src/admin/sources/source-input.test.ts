import { expect, test } from "vitest";

import { sourceInput, sourceTestInput } from "./source-input.ts";

const unitId = "5a7c9a52-58a5-4c43-8f0d-0f5d3f0c8a11";
const form = {
  name: " Musikschule ",
  slug: "musikschule",
  url: "webcal://example.org/a.ics",
  ownerUnitId: unitId,
  defaultUnitId: "none",
  defaultPlaceId: "",
  intervalMinutes: "60",
  priority: "-5",
  timeZone: "europe/berlin",
  publishPermission: "  ",
};

test("the form becomes the settings of a source", () => {
  expect(sourceInput.parse({ ...form, sourceId: "ignored" })).toEqual({
    name: "Musikschule",
    slug: "musikschule",
    url: "https://example.org/a.ics",
    ownerUnitId: unitId,
    defaultUnitId: null,
    defaultPlaceId: null,
    intervalMinutes: 60,
    priority: -5,
    timeZone: "Europe/Berlin",
    publishPermission: null,
  });
  expect(sourceInput.parse({ ...form, ownerUnitId: "none" }).ownerUnitId).toBeNull();
  expect(
    sourceInput.parse({ ...form, defaultUnitId: unitId, publishPermission: " Mail vom 1.1. " }),
  ).toMatchObject({ defaultUnitId: unitId, publishPermission: "Mail vom 1.1." });
});

test.each([
  ["name", " "],
  ["name", "x".repeat(101)],
  ["slug", "Musik Schule"],
  ["slug", "-a"],
  ["url", "ftp://example.org/a.ics"],
  ["url", "example.org/a.ics"],
  ["url", `https://example.org/${"x".repeat(2000)}`],
  ["ownerUnitId", ""],
  ["defaultUnitId", ""],
  ["defaultPlaceId", "hall"],
  ["intervalMinutes", "0"],
  ["intervalMinutes", "1.5"],
  ["intervalMinutes", "often"],
  ["priority", "101"],
  ["priority", "high"],
  ["timeZone", "Mitteleuropa"],
  ["publishPermission", "x".repeat(1001)],
])("%s refuses %j", (field, value) => {
  const { error } = sourceInput.safeParse({ ...form, [field]: value });

  expect(error?.issues.map(({ path }) => path[0])).toEqual([field]);
});

test("a test needs only the link, the time zone and the units", () => {
  const { url, timeZone, ownerUnitId, defaultUnitId } = form;

  expect(sourceTestInput.parse({ url, timeZone, ownerUnitId, defaultUnitId, name: "" })).toEqual({
    url: "https://example.org/a.ics",
    timeZone: "Europe/Berlin",
    ownerUnitId: unitId,
    defaultUnitId: null,
  });
});
