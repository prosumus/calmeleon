import { expect, test } from "vitest";

import { tokenForm } from "./validity.ts";

const now = new Date("2027-01-01T12:00:00Z");

test("a token ends after the chosen time, or never", () => {
  expect(tokenForm(now).parse({ name: " Website ", validity: "30" })).toEqual({
    name: "Website",
    expiresAt: new Date("2027-01-31T12:00:00Z"),
  });
  expect(tokenForm(now).parse({ name: "Website", validity: "unlimited" }).expiresAt).toBeNull();
});

test.each([
  { name: "  ", validity: "30" },
  { name: "x".repeat(101), validity: "30" },
  { name: "Website", validity: "9999" },
  { name: "Website" },
])("refuses %o", (input) => {
  expect(tokenForm(now).safeParse(input).success).toBe(false);
});
