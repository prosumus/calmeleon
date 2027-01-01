import { expect, test } from "vitest";

import { startHealthServer } from "./health-server.ts";

test("answers the probes until it is stopped", async () => {
  const server = await startHealthServer(0);
  const origin = `http://127.0.0.1:${server.port}`;

  const health = await fetch(`${origin}/health`);
  expect(health.status).toBe(200);
  expect(await health.json()).toEqual({ status: "ok" });
  expect((await fetch(`${origin}/other`)).status).toBe(404);

  await server.stop();
  await expect(fetch(`${origin}/health`)).rejects.toThrow();
});
