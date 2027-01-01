import { ZodError } from "zod";
import { expect, test } from "vitest";

import { calendarInput, calendarSlugInput, parseFilter } from "./calendar-input.ts";

const unitId = "5a7c9a52-58a5-4c43-8f0d-0f5d3f0c8a11";

function form(...entries: [string, string][]): FormData {
  const data = new FormData();
  for (const [name, value] of entries) data.append(name, value);
  return data;
}

test("the form becomes a filter, without the fields that are empty", () => {
  expect(
    parseFilter(
      form(
        ["name", "ignored"],
        ["filter.unit", unitId],
        ["filter.category", "Konzert"],
        ["filter.category", "Theater, Tanz"],
        ["filter.location", " Park \r\n\r\nRathaus\nPark"],
        ["filter.q", "  \n"],
        ["filter.-q", "abgesagt"],
      ),
    ),
  ).toEqual({
    unit: [unitId],
    category: ["Konzert", "Theater, Tanz"],
    location: ["Park", "Rathaus"],
    "-q": ["abgesagt"],
  });
  expect(parseFilter(form())).toEqual({});
});

test.each<[string, string]>([
  ["filter.unit", "stadt"],
  ["filter.-source", "x"],
  ["filter.q", "x".repeat(201)],
  ["filter.-location", Array.from({ length: 51 }, (_, index) => String(index)).join("\n")],
])("names the field %s if its value is refused", (name, value) => {
  let error: unknown;
  try {
    parseFilter(form([name, value]));
  } catch (caught) {
    error = caught;
  }
  expect(error).toBeInstanceOf(ZodError);
  expect((error as ZodError).issues.map(({ path }) => path)).toContainEqual([name]);
});

test("checks the other settings", () => {
  expect(calendarInput.parse({ name: " Musik ", ownerUnitId: unitId })).toEqual({
    name: "Musik",
    ownerUnitId: unitId,
  });
  expect(calendarInput.safeParse({ name: " ", ownerUnitId: unitId }).success).toBe(false);
  expect(calendarInput.safeParse({ name: "Musik", ownerUnitId: "" }).success).toBe(false);
  expect(calendarSlugInput.safeParse({ slug: "a/b" }).success).toBe(false);
});
