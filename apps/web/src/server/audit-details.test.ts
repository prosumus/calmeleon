import { expect, test } from "vitest";

import { forLog } from "./audit-details.ts";

test("the log keeps every value as text", () => {
  expect(forLog({ name: "Hall", latitude: 50.5, address: null, aliases: ["A", "B"] })).toEqual({
    name: "Hall",
    latitude: "50.5",
    address: null,
    aliases: "A\nB",
  });
});
