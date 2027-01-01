import { RateLimiterMemory, RateLimiterRes } from "rate-limiter-flexible";

import { clientAddress } from "./client-address.ts";
import { LoginError } from "./errors.ts";

const WINDOW_SECONDS = 15 * 60;
export const FAILURES_PER_ADDRESS = 30;
/** Higher, because reaching it also keeps the real user out. */
export const FAILURES_PER_USER = 100;

/** Slows down the guessing of passwords, links and the setup code. Counts in this process only. */
export interface LoginLimits {
  /**
   * Runs `check`, which returns `false` if the secret was wrong. Throws `LoginError` instead once
   * there were too many failures from this address or for this user.
   */
  guard(headers: Headers, username: string | null, check: () => Promise<boolean>): Promise<boolean>;
}

export function createLoginLimits(): LoginLimits {
  const perAddress = new RateLimiterMemory({
    points: FAILURES_PER_ADDRESS,
    duration: WINDOW_SECONDS,
  });
  const perUser = new RateLimiterMemory({ points: FAILURES_PER_USER, duration: WINDOW_SECONDS });

  return {
    async guard(headers, username, check) {
      const counters: [RateLimiterMemory, string][] = [[perAddress, clientAddress(headers)]];
      if (username !== null) counters.push([perUser, username.toLowerCase()]);

      // Counted before the check, so that many attempts at the same time do not slip through.
      for (const [limiter, key] of counters) await count(limiter, key);
      let isWrong = false;
      try {
        isWrong = !(await check());
        return !isWrong;
      } finally {
        if (!isWrong) for (const [limiter, key] of counters) await limiter.reward(key);
      }
    },
  };
}

async function count(limiter: RateLimiterMemory, key: string): Promise<void> {
  try {
    await limiter.consume(key);
  } catch (error) {
    throw error instanceof RateLimiterRes ? new LoginError("tooMany") : error;
  }
}
