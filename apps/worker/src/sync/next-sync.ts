import type { SourceSchedule } from "@calmeleon/db";

type Timing = Pick<SourceSchedule, "intervalMinutes" | "lastStartedAt" | "failures">;

const MINUTE = 60_000;
const FIRST_RETRY_MINUTES = 5;
const LONGEST_RETRY_MINUTES = 6 * 60;

/**
 * When a source has to be synchronised next; `null` means at once, because it never was.
 *
 * After a failure the source is tried again soon, and with every further one in a row after twice
 * the time. A source that was just restored is thus found quickly, and a dead one is left alone.
 */
export function nextSyncAt({ intervalMinutes, lastStartedAt, failures }: Timing): Date | null {
  if (!lastStartedAt) return null;
  return new Date(lastStartedAt.getTime() + delayMinutes(intervalMinutes, failures) * MINUTE);
}

function delayMinutes(intervalMinutes: number, failures: number): number {
  if (failures === 0) return intervalMinutes;
  const firstRetry = Math.min(FIRST_RETRY_MINUTES, intervalMinutes);
  const longestRetry = Math.max(LONGEST_RETRY_MINUTES, intervalMinutes);
  return Math.min(firstRetry * 2 ** (failures - 1), longestRetry);
}

export function isDue(schedule: Timing, now: Date): boolean {
  const next = nextSyncAt(schedule);
  return next === null || next <= now;
}
