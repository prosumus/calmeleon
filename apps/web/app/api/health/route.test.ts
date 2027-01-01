import { expect, test } from "vitest";

import { GET } from "./route.ts";

test("reports that the process is alive and is never cached", async () => {
  const response = GET();

  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toEqual({ status: "ok" });
});
