import { expect, test } from "vitest";

import { eventText } from "./event-text.ts";

const text = (event: Partial<Parameters<typeof eventText>[0]>) =>
  eventText({ title: "Concert", location: null, description: null, ...event });

test("title, place and description become one text", () => {
  expect(text({ location: "Town hall", description: "With\n\na choir" })).toBe(
    "Concert. Town hall. With a choir",
  );
  expect(text({ location: " " })).toBe("Concert");
});

test.each([null, "", "  ", "https://example.org/"])("the title %j makes no text", (title) => {
  expect(text({ title, description: "Much to read" })).toBeNull();
});

test.each([
  ["write to jane.doe+choir@mail.example.org now", "write to now"],
  ["mailto:info@example.org", ""],
  ["see https://example.org/a?b=c#d and www.example.org", "see and"],
  ["call 030 1234567 today", "call today"],
  ["call (030) 123 45-67", "call"],
  ["call +49 (0)30/1234567", "call"],
  ['<a href="https://example.org">Tickets</a>', "Tickets"],
])("contact details are left out of %j", (description, expected) => {
  expect(text({ description })).toBe(["Concert", expected].filter(Boolean).join(". "));
});

test.each(["Course A1, 20 places", "1 January 2027, 10:00 to 12:30", "0 to 99 years", "Room 007"])(
  "other numbers stay: %s",
  (description) => {
    expect(text({ description })).toBe(`Concert. ${description}`);
  },
);

test("long texts are cut", () => {
  expect(text({ description: "word ".repeat(100_000) })!.length).toBeLessThan(320);
});
