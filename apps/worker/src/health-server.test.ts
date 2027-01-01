import { expect, test, vi } from "vitest";

import { startHealthServer } from "./health-server.ts";

test("answers the probes until it is stopped", async () => {
  const server = await startHealthServer(
    0,
    () => Promise.resolve({ contentType: "text/plain", text: "up 1" }),
    { error: vi.fn() },
  );
  const origin = `http://127.0.0.1:${server.port}`;

  const health = await fetch(`${origin}/health`);
  expect(health.status).toBe(200);
  expect(await health.json()).toEqual({ status: "ok" });
  const metrics = await fetch(`${origin}/metrics`);
  expect(metrics.headers.get("Content-Type")).toBe("text/plain");
  expect(await metrics.text()).toBe("up 1");
  expect((await fetch(`${origin}/other`)).status).toBe(404);

  await server.stop();
  await expect(fetch(`${origin}/health`)).rejects.toThrow();
});

test("reports when the database cannot be read, and goes on", async () => {
  const logger = { error: vi.fn() };
  const server = await startHealthServer(0, () => Promise.reject(new Error("gone")), logger);
  const origin = `http://127.0.0.1:${server.port}`;

  expect((await fetch(`${origin}/metrics`)).status).toBe(503);
  expect(logger.error).toHaveBeenCalledOnce();
  expect((await fetch(`${origin}/health`)).status).toBe(200);
  await server.stop();
});
