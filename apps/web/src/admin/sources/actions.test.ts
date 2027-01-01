import { createAccess } from "@calmeleon/core";
import { JobQueueUnavailableError } from "@calmeleon/db";
import { beforeEach, expect, test, vi } from "vitest";

import { NotHeldError, SyncBusyError } from "../../server/errors.ts";
import {
  acceptRemovalsAction,
  deleteSourceAction,
  requestSyncAction,
  saveSourceAction,
  setSourceEnabledAction,
  testSourceAction,
} from "./actions.ts";

const services = vi.hoisted(() => ({
  acceptRemovals: vi.fn(),
  createSource: vi.fn(),
  deleteSource: vi.fn(),
  requestSync: vi.fn(),
  setSourceEnabled: vi.fn(),
  testSource: vi.fn(),
  updateSource: vi.fn(),
}));
const session = vi.hoisted(() => ({ requireSession: vi.fn() }));
const navigation = vi.hoisted(() => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect to ${path}`);
  }),
}));
vi.mock("../../server/sources.ts", () => services);
vi.mock("../../server/current-user.ts", () => session);
vi.mock("next/navigation", () => navigation);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const database = {};
const queue = {};
const access = createAccess({ userId: "ada", isAdmin: true, unitIds: [] });
const sourceId = "0b6f2f0e-7d4b-4c55-9d5f-0d1f4f1b7a10";
const unitId = "5a7c9a52-58a5-4c43-8f0d-0f5d3f0c8a11";

const entries = {
  name: "Stadt",
  slug: "stadt",
  url: "https://example.org/a.ics",
  ownerUnitId: unitId,
  defaultUnitId: "none",
  defaultPlaceId: "",
  intervalMinutes: "60",
  priority: "0",
  timeZone: "Europe/Berlin",
  publishPermission: "",
};
const settings = {
  ...entries,
  defaultUnitId: null,
  defaultPlaceId: null,
  intervalMinutes: 60,
  priority: 0,
  publishPermission: null,
};

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  session.requireSession.mockResolvedValue({ database, queue, access });
});

test("a new source is added and shown", async () => {
  services.createSource.mockResolvedValue({ id: sourceId });

  await expect(saveSourceAction({}, form(entries))).rejects.toThrow(
    `redirect to /admin/sources/${sourceId}`,
  );
  expect(services.createSource).toHaveBeenCalledExactlyOnceWith(database, access, settings);
});

test("an existing source is changed and shown", async () => {
  await expect(saveSourceAction({}, form({ ...entries, sourceId }))).rejects.toThrow(
    `redirect to /admin/sources/${sourceId}`,
  );
  expect(services.updateSource).toHaveBeenCalledExactlyOnceWith(
    database,
    access,
    queue,
    sourceId,
    settings,
  );
  expect(services.createSource).not.toHaveBeenCalled();
});

test("refused fields are named", async () => {
  const values = form({ ...entries, url: "nowhere", timeZone: "x" });
  const refused = { error: "invalid", fields: ["url", "timeZone"] };

  expect(await saveSourceAction({}, values)).toEqual(refused);
  expect(await testSourceAction({}, values)).toEqual(refused);
  expect(services.createSource).not.toHaveBeenCalled();
  expect(services.testSource).not.toHaveBeenCalled();
});

test("a link is tested without saving", async () => {
  const answer = { ok: false, error: "timeout: x" };
  services.testSource.mockResolvedValue(answer);

  expect(await testSourceAction({}, form({ ...entries, name: "" }))).toEqual({ result: answer });
  const { url, timeZone, ownerUnitId } = entries;
  expect(services.testSource).toHaveBeenCalledExactlyOnceWith(access, queue, {
    url,
    timeZone,
    ownerUnitId,
    defaultUnitId: null,
  });
});

test.each([
  ["true", true],
  ["false", false],
])("enabled=%s is passed on", async (enabled, expected) => {
  await setSourceEnabledAction({}, form({ sourceId, enabled }));
  expect(services.setSourceEnabled).toHaveBeenCalledExactlyOnceWith(database, access, {
    sourceId,
    enabled: expected,
  });
});

test("a requested sync returns the run that was the latest until then", async () => {
  expect(await requestSyncAction({}, form({ sourceId, lastRunId: "7" }))).toEqual({ result: "7" });
  expect(services.requestSync).toHaveBeenCalledExactlyOnceWith(database, access, queue, sourceId);

  services.requestSync.mockRejectedValueOnce(new SyncBusyError("busy"));
  expect(await requestSyncAction({}, form({ sourceId, lastRunId: "" }))).toEqual({
    error: "syncBusy",
  });
  services.requestSync.mockRejectedValueOnce(new JobQueueUnavailableError("no worker"));
  expect(await requestSyncAction({}, form({ sourceId, lastRunId: "" }))).toEqual({
    error: "queueUnavailable",
  });
});

test("an agreement carries the number that the editor saw", async () => {
  const values = { sourceId, lastRunId: "7", removals: "12" };
  expect(await acceptRemovalsAction({}, form(values))).toEqual({ result: "7" });
  expect(services.acceptRemovals).toHaveBeenCalledExactlyOnceWith(database, access, queue, {
    sourceId,
    removals: 12,
  });

  expect(await acceptRemovalsAction({}, form({ ...values, removals: "all" }))).toMatchObject({
    error: "invalid",
  });
  services.acceptRemovals.mockRejectedValueOnce(new NotHeldError("no"));
  expect(await acceptRemovalsAction({}, form(values))).toEqual({ error: "notHeld" });
});

test("a deleted source leads back to the list, a refused one does not", async () => {
  await expect(deleteSourceAction({}, form({ id: sourceId }))).rejects.toThrow(
    "redirect to /admin/sources",
  );
  expect(services.deleteSource).toHaveBeenCalledExactlyOnceWith(database, access, queue, sourceId);

  expect(await deleteSourceAction({}, form({ id: "all" }))).toMatchObject({ error: "invalid" });
});

test("nothing happens without a login", async () => {
  session.requireSession.mockRejectedValue(new Error("no login"));

  for (const action of [saveSourceAction, testSourceAction, requestSyncAction]) {
    await expect(action({}, form({ ...entries, sourceId, lastRunId: "" }))).rejects.toThrow(
      "no login",
    );
  }
  for (const service of Object.values(services)) expect(service).not.toHaveBeenCalled();
});
