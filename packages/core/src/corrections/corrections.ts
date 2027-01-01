import type {
  EventStatus,
  EventTime,
  EventVisibility,
  Recurrence,
} from "../events/source-event.ts";

/** When an event takes place, with the zone also for an all-day event. */
export type ZonedEventTime = EventTime & { timeZone: string };

/** The fields of a published event that editors can correct, as plain JSON. */
export interface CorrectableValues {
  title: string | null;
  description: string | null;
  location: string | null;
  url: string | null;
  organizerName: string | null;
  categories: string[];
  time: ZonedEventTime;
  status: EventStatus;
  visibility: EventVisibility;
  /** An ID and not a path, because a unit can be renamed or moved. */
  unitId: string | null;
}

export type CorrectionField = keyof CorrectableValues;

/** An editor's value for one field. */
export type Correction = {
  [Field in CorrectionField]: { field: Field; value: CorrectableValues[Field] };
}[CorrectionField];

/** What the sources and rules say about an event, before any correction. */
export interface UncorrectedEvent {
  values: CorrectableValues;
  recurrence: Recurrence | null;
}

export interface CorrectedValues {
  values: CorrectableValues;
  /** What was there before in the fields that a correction changed. `null` if none did. */
  sourceValues: Partial<CorrectableValues> | null;
}

/**
 * Puts the editors' values in the place of those from the sources. A correction that cannot be
 * used has no effect, but is kept by the caller for the time when it can.
 *
 * @param unitIds IDs of all units that exist
 */
export function applyCorrections(
  { values, recurrence }: UncorrectedEvent,
  corrections: readonly Correction[],
  unitIds: ReadonlySet<string>,
): CorrectedValues {
  const effective = corrections.filter((correction) => {
    const { field, value } = correction;
    if (isSameValue(value, values[field])) return false;
    // The rule of a series and the dates of its exceptions count from its start.
    if (field === "time") return recurrence === null;
    // Editors can hide an event, but not publish what its source keeps private.
    if (field === "visibility") return values.visibility === "public";
    if (field === "unitId") return value === null || unitIds.has(value);
    return true;
  });
  if (effective.length === 0) return { values, sourceValues: null };
  return {
    values: {
      ...values,
      ...Object.fromEntries(effective.map(({ field, value }) => [field, value])),
    },
    sourceValues: Object.fromEntries(effective.map(({ field }) => [field, values[field]])),
  };
}

/**
 * The corrections for a changed occurrence: its own, and those of its series in fields where the
 * sources say the same about both. Otherwise a corrected title would miss on a date that was only
 * moved.
 */
export function withSeriesCorrections(
  occurrence: { values: CorrectableValues; corrections: readonly Correction[] },
  series: { values: CorrectableValues; corrections: readonly Correction[] },
): Correction[] {
  const own = new Set(occurrence.corrections.map(({ field }) => field));
  return [
    ...occurrence.corrections,
    ...series.corrections.filter(
      ({ field }) =>
        field !== "time" &&
        !own.has(field) &&
        isSameValue(occurrence.values[field], series.values[field]),
    ),
  ];
}

/**
 * Whether the sources say something else than when the correction was made, and still not what the
 * editor wrote.
 */
export function hasSourceChanged(
  { field, sourceValue }: { field: CorrectionField; sourceValue: unknown },
  sourceValues: Partial<CorrectableValues> | null,
): boolean {
  const current = sourceValues?.[field];
  return current !== undefined && !isSameValue(current, sourceValue);
}

/** Compares two JSON values. The order of keys does not count, because the database changes it. */
export function isSameValue(a: unknown, b: unknown): boolean {
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return a === b;
  const [left, right] = [a as Record<string, unknown>, b as Record<string, unknown>];
  const keys = Object.keys(left);
  return (
    Array.isArray(a) === Array.isArray(b) &&
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) && isSameValue(left[key], right[key]))
  );
}
