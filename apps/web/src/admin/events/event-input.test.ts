import type { CorrectableValues } from "@calmeleon/core";
import { expect, test } from "vitest";
import { ZodError } from "zod";

import { readChanges, toFormValues } from "./event-input.ts";

const unitId = "0b6f2f0e-7d4b-4c55-9d5f-0d1f4f1b7a10";
const values: CorrectableValues = {
  title: "Konzert",
  description: "Zeile 1\nZeile 2",
  location: null,
  url: "javascript:from-the-feed",
  organizerName: null,
  categories: ["Musik", "Chor"],
  time: {
    allDay: false,
    startsAt: "2027-06-01T16:00:30Z",
    endsAt: "2027-06-01T18:00:00Z",
    timeZone: "Europe/Berlin",
  },
  status: "confirmed",
  visibility: "public",
  unitId,
  placeId: null,
};
const days: CorrectableValues["time"] = {
  allDay: true,
  startsOn: "2027-06-01",
  endsOn: "2027-06-03",
  timeZone: "Europe/Berlin",
};

/** What a browser sends: an empty checkbox is missing, and line breaks are CR LF. */
function send(shown: CorrectableValues, changes: Record<string, string> = {}) {
  const fields = { ...toFormValues(shown), ...changes };
  const { allDay, ...rest } = fields;
  return {
    ...Object.fromEntries(
      Object.entries(rest).map(([name, value]) => [name, value.replaceAll("\n", "\r\n")]),
    ),
    ...(allDay && { allDay }),
    seen: JSON.stringify(toFormValues(shown)),
  };
}

const refusedFields = (form: Record<string, unknown>) => {
  try {
    readChanges(form);
  } catch (error) {
    if (error instanceof ZodError) return error.issues.map(({ path }) => path[0]);
    throw error;
  }
  return [];
};

test("shows times in the zone of the event, and the last day of an all-day event", () => {
  expect(toFormValues(values)).toMatchObject({
    allDay: "",
    startDate: "2027-06-01",
    startTime: "18:00",
    endTime: "20:00",
    categories: "Musik\nChor",
    location: "",
  });
  expect(toFormValues({ ...values, time: days, unitId: null })).toMatchObject({
    allDay: "yes",
    startDate: "2027-06-01",
    endDate: "2027-06-02",
    unitId: "none",
  });
});

test.each([values, { ...values, time: days, title: null }])(
  "finds no change in a form that was only sent",
  (shown) => {
    expect(readChanges(send(shown))).toEqual({});
  },
);

test("reads only the changed fields", () => {
  const form = send(values, {
    title: " Frühlingskonzert ",
    description: "",
    categories: "Musik\n\n Jazz",
    unitId: "none",
    status: "cancelled",
  });
  expect(readChanges(form)).toEqual({
    title: "Frühlingskonzert",
    description: null,
    categories: ["Musik", "Jazz"],
    unitId: null,
    status: "cancelled",
  });
});

test("reads changed times, also between whole days and hours", () => {
  expect(readChanges(send(values, { startTime: "17:30" }))).toEqual({
    time: { ...values.time, startsAt: "2027-06-01T15:30:00Z" },
  });
  expect(readChanges(send(values, { allDay: "yes" }))).toEqual({
    time: { ...days, endsOn: "2027-06-02" },
  });
  expect(readChanges(send({ ...values, time: days }, { endDate: "2027-06-04" }))).toEqual({
    time: { ...days, endsOn: "2027-06-05" },
  });
});

test("leaves the time of a series alone, whose form has no dates", () => {
  const { allDay, startDate, startTime, endDate, endTime, timeZone, ...form } = send(
    { ...values, time: days },
    { title: "Kurs" },
  ) as Record<string, string>;
  expect([allDay, startDate, startTime, endDate, endTime, timeZone]).toHaveLength(6);
  expect(readChanges(form)).toEqual({ title: "Kurs" });
});

test.each([
  ["an empty title", { title: " " }, ["title"]],
  ["another protocol", { url: "ftp://example.org" }, ["url"]],
  ["an e-mail address", { organizerName: "a@example.org" }, ["organizerName"]],
  ["an end before the start", { endDate: "2027-05-31" }, ["endDate"]],
  ["a missing time", { startTime: "" }, ["startTime"]],
  ["a time that does not exist", { startTime: "25:00" }, ["endDate"]],
])("refuses %s and names the field", (_, changes, expected) => {
  expect(refusedFields(send(values, changes))).toEqual(expected);
});

test("refuses a form without what was shown", () => {
  expect(() => readChanges({ title: "Konzert" })).toThrow(ZodError);
  expect(() => readChanges({ ...send(values), seen: "{" })).toThrow(ZodError);
});

test("a place is chosen or taken away", () => {
  const placeId = "5a7c9a52-58a5-4c43-8f0d-0f5d3f0c8a11";
  expect(readChanges(send(values, { placeId }))).toEqual({ placeId });
  expect(readChanges(send({ ...values, placeId }, { placeId: "" }))).toEqual({ placeId: null });
  expect(refusedFields(send(values, { placeId: "hall" }))).toEqual(["placeId"]);
});
