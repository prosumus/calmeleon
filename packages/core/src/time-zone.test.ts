import { expect, test } from "vitest";

import { DEFAULT_TIME_ZONE, ianaName } from "./time-zone.ts";

test("the default time zone is known to the runtime", () => {
  const { timeZone } = new Intl.DateTimeFormat("en", {
    timeZone: DEFAULT_TIME_ZONE,
  }).resolvedOptions();

  expect(timeZone).toBe("Europe/Berlin");
});

test.each([
  ["europe/berlin", "Europe/Berlin"],
  ["UTC", "UTC"],
  ["Berlin", null],
  ["", null],
])("the time zone %j is %j", (name, expected) => {
  expect(ianaName(name)).toBe(expected);
});
