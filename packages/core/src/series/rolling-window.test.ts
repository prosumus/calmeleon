import { expect, test } from "vitest";

import { rollingWindow } from "./rolling-window.ts";

test("reaches from 3 months back to 18 months ahead, in whole days", () => {
  expect(rollingWindow("2027-05-31T17:30:12Z")).toEqual({
    from: "2027-02-28T00:00:00Z",
    to: "2028-11-30T00:00:00Z",
  });
});
