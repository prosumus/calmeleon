import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { LoginError } from "./errors.ts";
import {
  createLoginLimits,
  FAILURES_PER_ADDRESS,
  FAILURES_PER_USER,
  type LoginLimits,
} from "./login-limits.ts";

let limits: LoginLimits;
beforeEach(() => {
  vi.useFakeTimers();
  limits = createLoginLimits();
});
afterEach(() => {
  vi.useRealTimers();
});

const from = (address: string) => new Headers({ "x-forwarded-for": address });
const wrong = () => Promise.resolve(false);
const right = () => Promise.resolve(true);
const tooMany = new LoginError("tooMany");

async function fail(times: number, address: (attempt: number) => string, username: string | null) {
  for (let attempt = 0; attempt < times; attempt++) {
    expect(await limits.guard(from(address(attempt)), username, wrong)).toBe(false);
  }
}

test("one address may fail only so often, and again after a while", async () => {
  await fail(FAILURES_PER_ADDRESS, () => "192.0.2.1", null);

  const check = vi.fn(right);
  await expect(limits.guard(from("192.0.2.1"), null, check)).rejects.toEqual(tooMany);
  expect(check).not.toHaveBeenCalled();
  expect(await limits.guard(from("192.0.2.2"), null, right)).toBe(true);

  vi.advanceTimersByTime(15 * 60 * 1000 + 1);
  expect(await limits.guard(from("192.0.2.1"), null, right)).toBe(true);
});

test("one user is protected from many addresses, whatever the case of the name", async () => {
  await fail(FAILURES_PER_USER, (attempt) => `192.0.2.${attempt}`, "ada");

  await expect(limits.guard(from("198.51.100.1"), "Ada", right)).rejects.toEqual(tooMany);
  expect(await limits.guard(from("198.51.100.1"), "grace", right)).toBe(true);
});

test("attempts at the same time are counted", async () => {
  const check = vi.fn(wrong);
  const attempts = Array.from({ length: FAILURES_PER_ADDRESS + 20 }, () =>
    limits.guard(from("192.0.2.1"), null, check).catch(() => null),
  );
  await Promise.all(attempts);

  expect(check).toHaveBeenCalledTimes(FAILURES_PER_ADDRESS);
});

test("neither success nor an error of the server counts", async () => {
  for (let attempt = 0; attempt < FAILURES_PER_ADDRESS + 1; attempt++) {
    expect(await limits.guard(from("192.0.2.1"), "ada", right)).toBe(true);
    const broken = () => Promise.reject(new Error("no database"));
    await expect(limits.guard(from("192.0.2.1"), "ada", broken)).rejects.toThrow("no database");
  }
});
