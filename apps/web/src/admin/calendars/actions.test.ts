import { createAccess } from "@calmeleon/core";
import { ReservedSlugError } from "@calmeleon/db";
import { beforeEach, expect, test, vi } from "vitest";

import {
  deleteCalendarAction,
  previewCalendarAction,
  saveCalendarAction,
  setCalendarEnabledAction,
} from "./actions.ts";

const services = vi.hoisted(() => ({
  createCalendar: vi.fn(),
  deleteCalendar: vi.fn(),
  previewCalendar: vi.fn(),
  setCalendarEnabled: vi.fn(),
  updateCalendar: vi.fn(),
}));
const session = vi.hoisted(() => ({ requireSession: vi.fn() }));
vi.mock("../../server/calendars.ts", () => services);
vi.mock("../../server/current-user.ts", () => session);
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect to ${path}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const database = {};
const access = createAccess({ userId: "ada", isAdmin: true, unitIds: [] });
const calendarId = "0b6f2f0e-7d4b-4c55-9d5f-0d1f4f1b7a10";
const ownerUnitId = "5a7c9a52-58a5-4c43-8f0d-0f5d3f0c8a11";

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
}

beforeEach(() => {
  vi.resetAllMocks();
  session.requireSession.mockResolvedValue({ database, access });
});

const entries = { name: "Musik", ownerUnitId, "filter.category": "Konzert" };
const settings = { name: "Musik", ownerUnitId, filter: { category: ["Konzert"] } };

test("a new calendar is saved with its link and shown", async () => {
  services.createCalendar.mockResolvedValue({ id: calendarId });
  await expect(saveCalendarAction({}, form({ ...entries, slug: "musik" }))).rejects.toThrow(
    `redirect to /admin/calendars/${calendarId}`,
  );
  expect(services.createCalendar).toHaveBeenCalledWith(database, access, {
    ...settings,
    slug: "musik",
  });
});

test("a calendar is changed without its link", async () => {
  services.updateCalendar.mockResolvedValue({ id: calendarId });
  const values = form({ ...entries, calendarId, slug: "another" });
  await expect(saveCalendarAction({}, values)).rejects.toThrow("redirect to");
  expect(services.updateCalendar).toHaveBeenCalledWith(database, access, calendarId, settings);
});

test("what is refused is explained", async () => {
  expect(await saveCalendarAction({}, form(entries))).toEqual({
    error: "invalid",
    fields: ["slug"],
  });
  expect(
    await saveCalendarAction({}, form({ ...entries, slug: "musik", "filter.unit": "x" })),
  ).toEqual({ error: "invalid", fields: ["filter.unit"] });
  expect(services.createCalendar).not.toHaveBeenCalled();

  services.createCalendar.mockRejectedValue(new ReservedSlugError("reserved"));
  expect(await saveCalendarAction({}, form({ ...entries, slug: "events" }))).toEqual({
    error: "slugReserved",
  });
});

test("the preview needs only the filter", async () => {
  const preview = { items: [], hasMore: false };
  services.previewCalendar.mockResolvedValue(preview);
  expect(await previewCalendarAction({}, form({ "filter.q": "Chor" }))).toEqual({
    result: preview,
  });
  expect(services.previewCalendar).toHaveBeenCalledWith(
    database,
    { q: ["Chor"] },
    expect.any(Date),
  );
});

test("a calendar is switched off and deleted", async () => {
  expect(await setCalendarEnabledAction({}, form({ calendarId, enabled: "false" }))).toEqual({});
  expect(services.setCalendarEnabled).toHaveBeenCalledWith(database, access, {
    calendarId,
    enabled: false,
  });
  await expect(deleteCalendarAction({}, form({ id: calendarId }))).rejects.toThrow(
    "redirect to /admin/calendars",
  );
  expect(services.deleteCalendar).toHaveBeenCalledWith(database, access, calendarId);
  expect(await deleteCalendarAction({}, form({ id: "x" }))).toMatchObject({ error: "invalid" });
});
