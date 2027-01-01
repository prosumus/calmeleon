import {
  type CorrectableValues,
  type CorrectionValues,
  correctionValues,
  type ZonedEventTime,
} from "@calmeleon/core";
import { z } from "zod";

import { type EventFormValues, NO_UNIT, YES } from "./event-form-values.ts";

/** What the form shows, as texts. Times are those in the zone of the event. */
export function toFormValues(values: CorrectableValues): EventFormValues {
  return {
    title: values.title ?? "",
    description: values.description ?? "",
    location: values.location ?? "",
    url: values.url ?? "",
    organizerName: values.organizerName ?? "",
    categories: values.categories.join("\n"),
    status: values.status,
    unitId: values.unitId ?? NO_UNIT,
    placeId: values.placeId ?? "",
    timeZone: values.time.timeZone,
    ...toTimeFields(values.time),
  };
}

function toTimeFields(time: ZonedEventTime) {
  if (time.allDay) {
    return {
      allDay: YES,
      startDate: time.startsOn,
      startTime: "",
      // People name the last day, not the day after it.
      endDate: Temporal.PlainDate.from(time.endsOn).subtract({ days: 1 }).toString(),
      endTime: "",
    };
  }
  const [start, end] = [time.startsAt, time.endsAt].map((instant) =>
    Temporal.Instant.from(instant).toZonedDateTimeISO(time.timeZone),
  ) as [Temporal.ZonedDateTime, Temporal.ZonedDateTime];
  const clock = (moment: Temporal.ZonedDateTime) =>
    moment.toPlainTime().toString({ smallestUnit: "minute" });
  return {
    allDay: "",
    startDate: start.toPlainDate().toString(),
    startTime: clock(start),
    endDate: end.toPlainDate().toString(),
    endTime: clock(end),
  };
}

const orNull = (text: string) => text.trim() || null;

/** How each field of the form that stands alone becomes a value. */
const conversions = {
  title: orNull,
  description: orNull,
  location: orNull,
  url: orNull,
  organizerName: orNull,
  categories: (text: string) => text.split("\n").filter((line) => line.trim() !== ""),
  status: (text: string) => text,
  unitId: (text: string) => (text === NO_UNIT ? null : text),
  placeId: orNull,
} satisfies Partial<Record<keyof CorrectionValues, (text: string) => unknown>>;

const timeFields = ["allDay", "startDate", "startTime", "endDate", "endTime"] as const;

const clockTime = z.string().regex(/^\d{2}:\d{2}$/);
const days = z.object({ startDate: z.iso.date(), endDate: z.iso.date() });
const moments = days.extend({ startTime: clockTime, endTime: clockTime });

const formTexts = z.record(z.string(), z.string());

/**
 * The fields that the editor changed in the form, checked. Comparing with what the form showed at
 * first keeps everything else as it is, even if somebody changed it meanwhile.
 *
 * @throws ZodError with the names of the form's fields
 */
export function readChanges(form: Record<string, unknown>): CorrectionValues {
  // Browsers send line breaks as CR LF.
  const sent = Object.fromEntries(
    Object.entries(form).flatMap(([name, value]) =>
      typeof value === "string" ? [[name, value.replaceAll("\r\n", "\n")]] : [],
    ),
  );
  const seen = formTexts.parse(parseJson(sent["seen"]));
  const isChanged = (name: string) =>
    (sent[name] ?? "") !== (seen[name] ?? "").replaceAll("\r\n", "\n");

  const values: Record<string, unknown> = {};
  for (const [field, convert] of Object.entries(conversions)) {
    const text = sent[field];
    if (text !== undefined && isChanged(field)) values[field] = convert(text);
  }
  // The form of a series has no dates. An empty checkbox is not sent at all.
  if (sent["startDate"] !== undefined && timeFields.some(isChanged))
    values["time"] = readTime(sent);

  const result = correctionValues.safeParse(values);
  if (result.success) return result.data;
  throw new z.ZodError(
    result.error.issues.map((issue) =>
      issue.path[0] === "time" ? { ...issue, path: ["endDate"] } : issue,
    ),
  );
}

function parseJson(text: string | undefined): unknown {
  try {
    return JSON.parse(text ?? "");
  } catch {
    return undefined;
  }
}

function readTime(sent: Record<string, string>): unknown {
  const timeZone = sent["timeZone"] ?? "";
  if (sent["allDay"] === YES) {
    const { startDate, endDate } = days.parse(sent);
    const endsOn = Temporal.PlainDate.from(endDate).add({ days: 1 }).toString();
    return { allDay: true, startsOn: startDate, endsOn, timeZone };
  }
  const { startDate, startTime, endDate, endTime } = moments.parse(sent);
  return {
    allDay: false,
    startsAt: toInstant(startDate, startTime, timeZone),
    endsAt: toInstant(endDate, endTime, timeZone),
    timeZone,
  };
}

/** `null`, which is refused afterwards, if there is no such time or zone. */
function toInstant(date: string, time: string, timeZone: string): string | null {
  try {
    return Temporal.PlainDateTime.from(`${date}T${time}`)
      .toZonedDateTime(timeZone)
      .toInstant()
      .toString({ smallestUnit: "second" });
  } catch {
    return null;
  }
}
