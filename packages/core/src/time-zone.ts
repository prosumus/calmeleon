/** Time zone of events whose feed names none, unless the source sets another one. */
export const DEFAULT_TIME_ZONE = "Europe/Berlin";

/** The spelling of the runtime for an IANA name, or `null` if it does not know the name. */
export function ianaName(name: string): string | null {
  if (!name) return null;
  try {
    return Temporal.Instant.fromEpochMilliseconds(0).toZonedDateTimeISO(name).timeZoneId;
  } catch {
    return null;
  }
}
