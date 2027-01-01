import { DEFAULT_TIME_ZONE } from "@calmeleon/core";
import { createFormatter } from "next-intl";
import { expect, test } from "vitest";

import { formats } from "./formats.ts";
import { locale } from "./locale.ts";

const format = createFormatter({ locale, formats, timeZone: DEFAULT_TIME_ZONE });
// ICU puts a no-break space before the percent sign.
const plain = (text: string) => text.replaceAll("\u00a0", " ");

test.each([
  ["date", "01.07.2027"],
  ["fullDate", "Donnerstag, 1. Juli 2027"],
  ["month", "Juli 2027"],
  ["time", "00:30"],
  ["dateTime", "01.07.2027, 00:30"],
] as const)("formats a summer night in German local time as %s", (name, expected) => {
  expect(format.dateTime(new Date("2027-06-30T22:30:00Z"), name)).toBe(expected);
});

test("uses winter time in winter", () => {
  expect(format.dateTime(new Date("2027-01-01T17:30:00Z"), "dateTime")).toBe("01.01.2027, 18:30");
});

test.each([
  ["integer", 12345.4, "12.345"],
  ["percent", 0.874, "87 %"],
] as const)("formats a number as %s", (name, value, expected) => {
  expect(plain(format.number(value, name))).toBe(expected);
});
