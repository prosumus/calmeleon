import { createAccess, NO_ADDRESS } from "@calmeleon/core";
import { OrgUnitCycleError } from "@calmeleon/db";
import { beforeEach, expect, test, vi } from "vitest";

import { NameTakenError, UnitInRulesError, UnitInUseError } from "../../server/errors.ts";
import {
  createUnitAction,
  deleteUnitAction,
  moveUnitAction,
  renameUnitAction,
  updateUnitAddressAction,
} from "./actions.ts";

const services = vi.hoisted(() => ({
  createUnit: vi.fn(),
  deleteUnit: vi.fn(),
  moveUnit: vi.fn(),
  renameUnit: vi.fn(),
  updateUnit: vi.fn(),
}));
const session = vi.hoisted(() => ({ requireSession: vi.fn() }));
const navigation = vi.hoisted(() => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect to ${path}`);
  }),
}));
vi.mock("../../server/units.ts", () => services);
vi.mock("../../server/current-user.ts", () => session);
vi.mock("next/navigation", () => navigation);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const database = {};
const queue = {};
const access = createAccess({ userId: "ada", isAdmin: true, unitIds: [] });
const unitId = "0b6f2f0e-7d4b-4c55-9d5f-0d1f4f1b7a10";
const parentId = "5a7c9a52-58a5-4c43-8f0d-0f5d3f0c8a11";
const names = { name: "Musik", slug: "musik" };

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  session.requireSession.mockResolvedValue({ database, queue, access });
});

test.each([
  ["top", null],
  [parentId, parentId],
])("a new unit below %s is added and shown", async (value, expected) => {
  services.createUnit.mockResolvedValue({ id: unitId });

  await expect(createUnitAction({}, form({ ...names, parentId: value }))).rejects.toThrow(
    `redirect to /admin/units/${unitId}`,
  );
  expect(services.createUnit).toHaveBeenCalledExactlyOnceWith(database, access, {
    ...names,
    parentId: expected,
  });
});

test("names and places are passed on", async () => {
  expect(await renameUnitAction({}, form({ ...names, unitId }))).toEqual({ result: undefined });
  expect(services.renameUnit).toHaveBeenCalledExactlyOnceWith(database, access, queue, {
    ...names,
    unitId,
  });

  expect(await moveUnitAction({}, form({ unitId, parentId: "top" }))).toEqual({
    result: undefined,
  });
  expect(services.moveUnit).toHaveBeenCalledExactlyOnceWith(database, access, queue, {
    unitId,
    parentId: null,
  });
});

test("an address is passed on, and empty fields remove it", async () => {
  const mapUrl = "https://maps.example.org/markt";
  const sent = { unitId, address: " Markt 1 ", coordinates: "50.5, 11.25", mapUrl };
  await updateUnitAddressAction({}, form(sent));
  const address = { address: "Markt 1", latitude: 50.5, longitude: 11.25, mapUrl };
  expect(services.updateUnit).toHaveBeenLastCalledWith(database, access, queue, unitId, address);

  await updateUnitAddressAction({}, form({ unitId, address: "", coordinates: "", mapUrl: "" }));
  expect(services.updateUnit).toHaveBeenLastCalledWith(database, access, queue, unitId, NO_ADDRESS);
});

test("contact data is checked only as far as it becomes a link", async () => {
  const address = { address: "", coordinates: "", mapUrl: "" };
  const contact = { email: " ms@example.org ", phone: "", website: "https://example.org" };
  await updateUnitAddressAction({}, form({ unitId, ...address, ...contact }));
  expect(services.updateUnit).toHaveBeenLastCalledWith(database, access, queue, unitId, {
    ...NO_ADDRESS,
    email: "ms@example.org",
    phone: null,
    website: "https://example.org",
  });
  const hostile = form({ unitId, ...address, website: "javascript:alert(1)" });
  expect(await updateUnitAddressAction({}, hostile)).toMatchObject({ error: "invalid" });
});

test("coordinates are from Google only as long as nobody changes them", async () => {
  const sent = {
    unitId,
    address: "",
    coordinates: "50.5, 11.25",
    mapUrl: "",
    googlePlaceId: "ChIJ-1",
    googleCoordinates: "50.5, 11.25",
  };
  const sentTo = () => services.updateUnit.mock.lastCall?.[4] as unknown;
  await updateUnitAddressAction({}, form(sent));
  expect(sentTo()).toMatchObject({ coordinatesFromGoogle: true, googlePlaceId: "ChIJ-1" });
  await updateUnitAddressAction({}, form({ ...sent, coordinates: "50.6, 11.25" }));
  expect(sentTo()).toMatchObject({ latitude: 50.6, coordinatesFromGoogle: false });
  await updateUnitAddressAction({}, form({ ...sent, coordinates: "", googleCoordinates: "" }));
  expect(sentTo()).toMatchObject({ latitude: null, coordinatesFromGoogle: false });
});

test("refused fields are named", async () => {
  const values = { name: " ", slug: "Musik Schule", parentId: "top", unitId };

  expect(await createUnitAction({}, form(values))).toEqual({
    error: "invalid",
    fields: ["name", "slug"],
  });
  expect(await moveUnitAction({}, form({ unitId, parentId: "below" }))).toMatchObject({
    error: "invalid",
  });
  for (const service of Object.values(services)) expect(service).not.toHaveBeenCalled();
});

test("refusals are explained", async () => {
  services.createUnit.mockRejectedValueOnce(new NameTakenError("taken"));
  expect(await createUnitAction({}, form({ ...names, parentId }))).toEqual({ error: "nameTaken" });
  services.moveUnit.mockRejectedValueOnce(new OrgUnitCycleError("cycle"));
  expect(await moveUnitAction({}, form({ unitId, parentId }))).toEqual({ error: "unitCycle" });
  services.renameUnit.mockRejectedValueOnce(new UnitInRulesError("rules"));
  expect(await renameUnitAction({}, form({ ...names, unitId }))).toEqual({ error: "unitInRules" });
  services.deleteUnit.mockRejectedValueOnce(new UnitInUseError("used"));
  expect(await deleteUnitAction({}, form({ id: unitId }))).toEqual({ error: "unitInUse" });
});

test("a deleted unit leads back to the tree", async () => {
  await expect(deleteUnitAction({}, form({ id: unitId }))).rejects.toThrow(
    "redirect to /admin/units",
  );
  expect(services.deleteUnit).toHaveBeenCalledExactlyOnceWith(database, access, queue, unitId);
});
