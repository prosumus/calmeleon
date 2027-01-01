import { RRuleTemporal } from "rrule-temporal";

/**
 * Limits for one rule. Feeds are untrusted, and a rule such as "every second" would otherwise
 * keep the process busy for hours. They allow every day of a hundred years.
 */
const LIMITS = { maxIterations: 40_000, maxCandidateEvaluations: 50_000 };

/**
 * Reads an `RRULE` value for a series that starts at `start`. The start always counts as the first
 * occurrence, also if the rule does not match it.
 *
 * @throws if the rule is not valid. Its methods throw if it exceeds the limits.
 */
export function createRule(rule: string, start: Temporal.ZonedDateTime): RRuleTemporal {
  return new RRuleTemporal({
    rruleString: localUntilToUtc(rule, start.timeZoneId),
    dtstart: start,
    includeDtstart: true,
    temporal: Temporal,
    ...LIMITS,
  });
}

/** Many programs write `UNTIL` in local time, although the standard asks for UTC. */
export function localUntilToUtc(rule: string, timeZone: string): string {
  return rule.replace(/(?<=\bUNTIL=)\d{8}T\d{6}(?!Z|\d)/i, (until) =>
    Temporal.PlainDateTime.from(until)
      .toZonedDateTime(timeZone)
      .toInstant()
      .toString({ smallestUnit: "second" })
      .replace(/[-:]/g, ""),
  );
}
