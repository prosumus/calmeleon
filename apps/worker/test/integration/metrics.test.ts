import { randomUUID } from "node:crypto";

import { openDatabase, type Database } from "@calmeleon/db";
import { startTestDatabase, type TestDatabase } from "@calmeleon/db/testing";
import { pino } from "pino";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

import { FeedError } from "../../src/feed/feed-error.ts";
import { startWorker, type Worker } from "../../src/worker.ts";

let server: TestDatabase;
let database: Database;
let worker: Worker | undefined;

beforeAll(async () => {
  server = await startTestDatabase();
  database = openDatabase({ url: server.url });
});
afterAll(async () => {
  await worker?.stop();
  await database?.close();
  await server?.stop();
});

test("reports good and failed runs, and leaves out paused sources", async () => {
  const unit = await database.orgUnits.create({ slug: "unit", name: "Unit", parentId: null });
  for (const slug of ["good", "broken", "paused"]) {
    await database.sources.create({
      slug,
      name: slug,
      url: `https://calendar.example.org/${slug}?token=${randomUUID()}`,
      ownerUnitId: unit.id,
      enabled: slug !== "paused",
    });
  }
  const before = Date.now() / 1000;
  const started = await startWorker({
    databaseUrl: server.url,
    logger: pino({ level: "silent" }),
    pollingIntervalSeconds: 0.5,
    fetchFeed: (url) =>
      url.includes("good")
        ? Promise.resolve({ status: "unchanged" })
        : Promise.reject(new FeedError("timeout", "Too slow")),
  });
  worker = started;

  const text = await vi.waitFor(
    async () => {
      const metrics = await started.readMetrics();
      expect(metrics.contentType).toContain("text/plain");
      expect(metrics.text).toContain('calmeleon_sync_runs_total{outcome="unchanged"} 1');
      expect(metrics.text).toContain('calmeleon_sync_runs_total{outcome="failed"} 1');
      // A run can end while the metrics are read, and then only the counter knows about it.
      expect(metrics.text).toContain('calmeleon_source_failures{source="broken"} 1');
      expect(metrics.text).toMatch(/last_success_timestamp_seconds\{source="good"\} [1-9]/);
      expect(metrics.text).toContain('calmeleon_queue_jobs{queue="sync-source",state="active"} 0');
      return metrics.text;
    },
    { timeout: 20_000, interval: 200 },
  );

  expect(text).toContain('calmeleon_source_failures{source="good"} 0');
  expect(text).toContain('calmeleon_source_held{source="good"} 0');
  expect(text).toContain('calmeleon_source_last_success_timestamp_seconds{source="broken"} 0');
  expect(text).toContain('calmeleon_source_interval_seconds{source="good"} 3600');
  const success = /last_success_timestamp_seconds\{source="good"\} ([\d.]+)/.exec(text)?.[1];
  expect(Number(success)).toBeGreaterThanOrEqual(before);
  for (const kind of ["unit", "duplicate"]) {
    expect(text).toContain(`calmeleon_suggestions_decided{kind="${kind}",verdict="accepted"} 0`);
  }
  expect(text).toContain("process_resident_memory_bytes");
  expect(text).not.toContain("paused");
  expect(text).not.toContain("token");
});
