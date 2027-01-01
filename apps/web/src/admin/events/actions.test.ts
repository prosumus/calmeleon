import { createAccess } from "@calmeleon/core";
import { beforeEach, expect, test, vi } from "vitest";

import { NotFoundError } from "../../server/errors.ts";
import {
  confirmCorrectionAction,
  correctEventAction,
  hideEventAction,
  undoCorrectionAction,
} from "./actions.ts";

const services = vi.hoisted(() => ({
  confirmCorrection: vi.fn(),
  correctEvent: vi.fn(),
  undoCorrection: vi.fn(),
}));
const session = vi.hoisted(() => ({ requireSession: vi.fn() }));
vi.mock("../../server/events.ts", () => services);
vi.mock("../../server/current-user.ts", () => session);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const database = {};
const access = createAccess({ userId: "ada", isAdmin: true, unitIds: [] });
const eventId = "0b6f2f0e-7d4b-4c55-9d5f-0d1f4f1b7a10";
const now = expect.any(Date) as Date;

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  session.requireSession.mockResolvedValue({ database, access });
});

test("passes on only what was changed", async () => {
  const seen = JSON.stringify({ title: "Konzert", location: "Kirche" });
  const entries = form({ eventId, seen, title: "Chor", location: "Kirche" });
  expect(await correctEventAction({}, entries)).toEqual({ result: undefined });
  expect(services.correctEvent).toHaveBeenCalledWith(
    database,
    access,
    { eventId, values: { title: "Chor" } },
    now,
  );
});

test("names the refused fields", async () => {
  const entries = form({ eventId, seen: "{}", url: "nothing" });
  expect(await correctEventAction({}, entries)).toEqual({ error: "invalid", fields: ["url"] });
  expect(services.correctEvent).not.toHaveBeenCalled();
});

test("hides an event", async () => {
  await hideEventAction({}, form({ eventId }));
  expect(services.correctEvent).toHaveBeenCalledWith(
    database,
    access,
    { eventId, values: { visibility: "private" } },
    now,
  );
});

test.each([
  [undoCorrectionAction, services.undoCorrection],
  [confirmCorrectionAction, services.confirmCorrection],
])("undoes and confirms the correction of one field", async (action, service) => {
  await action({}, form({ eventId, field: "title" }));
  expect(service).toHaveBeenCalledWith(database, access, { eventId, field: "title" }, now);

  expect(await action({}, form({ eventId, field: "uid" }))).toMatchObject({ error: "invalid" });
  service.mockRejectedValue(new NotFoundError());
  expect(await action({}, form({ eventId, field: "title" }))).toEqual({ error: "notFound" });
});
