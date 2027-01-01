import { expect, test } from "vitest";

import { DEFAULT_TIME_ZONE } from "./time-zone.ts";

test("the default time zone is known to the runtime", () => {
  const { timeZone } = new Intl.DateTimeFormat("en", {
    timeZone: DEFAULT_TIME_ZONE,
  }).resolvedOptions();

  expect(timeZone).toBe("Europe/Berlin");
});
