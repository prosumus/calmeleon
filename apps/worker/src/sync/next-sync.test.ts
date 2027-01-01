import { expect, test } from "vitest";

import { isDue, nextSyncAt } from "./next-sync.ts";

const lastStartedAt = new Date("2027-03-01T12:00:00Z");

const minutesUntilNext = (intervalMinutes: number, failures: number) => {
  const next = nextSyncAt({ intervalMinutes, lastStartedAt, failures });
  return (next!.getTime() - lastStartedAt.getTime()) / 60_000;
};

test("waits for the interval after a good run", () => {
  expect(minutesUntilNext(60, 0)).toBe(60);
  expect(minutesUntilNext(7 * 24 * 60, 0)).toBe(7 * 24 * 60);
});

test("doubles the delay with every failure, up to six hours", () => {
  expect([1, 2, 3, 4, 5, 6, 7, 8, 1_000_000].map((n) => minutesUntilNext(60, n))).toEqual([
    5, 10, 20, 40, 80, 160, 320, 360, 360,
  ]);
});

test("retries a frequent source not earlier and a rare one not later than its interval", () => {
  expect(minutesUntilNext(2, 1)).toBe(2);
  expect(minutesUntilNext(24 * 60, 50)).toBe(24 * 60);
});

test("is due from that time on, or if there was no run", () => {
  const schedule = { intervalMinutes: 60, lastStartedAt, failures: 0 };

  expect(isDue(schedule, new Date("2027-03-01T12:59:59Z"))).toBe(false);
  expect(isDue(schedule, new Date("2027-03-01T13:00:00Z"))).toBe(true);
  expect(isDue({ ...schedule, lastStartedAt: null }, lastStartedAt)).toBe(true);
});
