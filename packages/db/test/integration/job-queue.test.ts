import { PgBoss } from "pg-boss";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

import {
  FEED_TEST_QUEUE,
  type FeedTestResult,
  type JobQueue,
  JobQueueUnavailableError,
  openJobQueue,
  PUBLISH_QUEUE,
  SYNC_QUEUE,
} from "../../src/index.ts";
import { startTestDatabase, type TestDatabase } from "../support/test-database.ts";

let server: TestDatabase;
let boss: PgBoss;
let queue: JobQueue;
const onError = vi.fn();

beforeAll(async () => {
  server = await startTestDatabase();
});
afterAll(() => server?.stop());
beforeEach(() => {
  queue = openJobQueue({ url: server.url, onError, answerTimeoutMs: 2_000 });
});
afterEach(() => queue.close());

const job = { url: "https://example.org/secret.ics", timeZone: "Europe/Berlin" };

test("without the tables of the worker it is unavailable, and works once they are there", async () => {
  await expect(queue.requestSync({ sourceId: "1" })).rejects.toThrow(JobQueueUnavailableError);

  boss = new PgBoss(server.url);
  await boss.start();
  await expect(queue.requestSync({ sourceId: "1" })).rejects.toThrow(JobQueueUnavailableError);

  await boss.createQueue(SYNC_QUEUE, { policy: "exclusive" });
  await boss.createQueue(PUBLISH_QUEUE, { policy: "stately" });
  await boss.createQueue(FEED_TEST_QUEUE, { retryLimit: 0 });
  expect(await queue.requestSync({ sourceId: "1" })).toBe(true);
});

describe("with a worker", () => {
  afterAll(() => boss?.stop());
  const stored = () => boss.findJobs(FEED_TEST_QUEUE);

  test("a sync is queued once per source, with what was confirmed", async () => {
    expect(await queue.requestSync({ sourceId: "2", acceptedRemovals: 3 })).toBe(true);
    expect(await queue.requestSync({ sourceId: "2" })).toBe(false);

    const [first] = await boss.findJobs(SYNC_QUEUE, { key: "2" });
    expect(first?.data).toEqual({ sourceId: "2", acceptedRemovals: 3 });
  });

  test("several requests to publish share one job", async () => {
    await Promise.all([queue.requestPublish(), queue.requestPublish()]);

    expect(await boss.findJobs(PUBLISH_QUEUE)).toHaveLength(1);
  });

  test("a test of a link that nobody does ends, and leaves no link behind", async () => {
    expect(await queue.testFeed(job)).toEqual({
      ok: false,
      error: expect.stringMatching(/^no-answer: /) as unknown,
    });
    expect(await stored()).toEqual([]);
  });

  test("a test of a link returns the answer, and leaves no link behind", async () => {
    const answer: FeedTestResult = { ok: true, name: null, events: 0, skipped: 0, samples: [] };
    const options = { pollingIntervalSeconds: 0.5 };
    await boss.work(FEED_TEST_QUEUE, options, async ([received]) => {
      expect(received?.data).toEqual(job);
      return Promise.resolve(answer);
    });
    expect(await queue.testFeed(job)).toEqual(answer);
    expect(await stored()).toEqual([]);

    await boss.offWork(FEED_TEST_QUEUE);
    await boss.work(FEED_TEST_QUEUE, options, () => Promise.reject(new Error("crash")));
    expect(await queue.testFeed(job)).toMatchObject({ ok: false });
    expect(await stored()).toEqual([]);
    await boss.offWork(FEED_TEST_QUEUE);
  });
});

test("closing a queue that was never used is fine", async () => {
  const unused = openJobQueue({ url: server.url, onError });
  await expect(unused.close()).resolves.toBeUndefined();
});
