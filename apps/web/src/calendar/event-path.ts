import type { Occurrence } from "@calmeleon/core";

/** The page of an event, for a series with the date that was chosen. */
export function eventPath(id: string, occurrence?: Pick<Occurrence, "startsAt">): string {
  const path = `/events/${id}`;
  return occurrence ? `${path}?${new URLSearchParams({ date: occurrence.startsAt })}` : path;
}

/** The date that was chosen, or else the next one, or else the last one. */
export function chooseOccurrence<T extends Pick<Occurrence, "startsAt" | "endsAt">>(
  occurrences: readonly T[],
  date: string | undefined,
  now: Date,
): T | undefined {
  return (
    occurrences.find(({ startsAt }) => startsAt === date) ??
    occurrences.find(({ endsAt }) => Date.parse(endsAt) > now.getTime()) ??
    occurrences.at(-1)
  );
}
