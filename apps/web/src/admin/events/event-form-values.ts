// Also used in the browser, so it must not import anything that needs the server.

/** Stands for "no unit" in the form, because a choice cannot be empty. */
export const NO_UNIT = "none";

/** What a checked checkbox sends. */
export const YES = "yes";

/** What the form of an event contains, by the names of its fields. */
export type EventFormValues = Record<
  | "title"
  | "description"
  | "location"
  | "url"
  | "organizerName"
  | "categories"
  | "status"
  | "unitId"
  | "placeId"
  | "timeZone"
  | "allDay"
  | "startDate"
  | "startTime"
  | "endDate"
  | "endTime",
  string
>;
