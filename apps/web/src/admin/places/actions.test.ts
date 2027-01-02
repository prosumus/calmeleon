import { createAccess } from "@calmeleon/core";
import { beforeEach, expect, test, vi } from "vitest";

import { PlaceInUseError, PlaceMisfitError, PlaceNameTakenError } from "../../server/errors.ts";
import {
  createPlacesAction,
  decidePlaceTextAction,
  undoPlaceTextAction,
  deletePlaceAction,
  movePlaceAction,
  updatePlaceAction,
} from "./actions.ts";

const services = vi.hoisted(() => ({
  createPlaces: vi.fn(),
  deletePlace: vi.fn(),
  updatePlace: vi.fn(),
}));
const texts = vi.hoisted(() => ({ decidePlaceText: vi.fn(), undoPlaceText: vi.fn() }));
const session = vi.hoisted(() => ({ requireSession: vi.fn() }));
vi.mock("../../server/places.ts", () => services);
vi.mock("../../server/place-texts.ts", () => texts);
vi.mock("../../server/current-user.ts", () => session);
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect to ${path}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const database = {};
const queue = {};
const access = createAccess({ userId: "ada", isAdmin: true, unitIds: [] });
const id = "0b6f2f0e-7d4b-4c55-9d5f-0d1f4f1b7a10";
const parentId = "5a7c9a52-58a5-4c43-8f0d-0f5d3f0c8a11";

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
}

beforeEach(() => {
  vi.resetAllMocks();
  session.requireSession.mockResolvedValue({ database, queue, access });
});

test("checked values are passed on", async () => {
  const done = { result: undefined };
  const names = form({ parentId, kind: "room", names: "A\nB" });
  expect(await createPlacesAction({}, names)).toEqual(done);
  expect(services.createPlaces).toHaveBeenCalledExactlyOnceWith(database, access, queue, [
    { parentId, kind: "room", name: "A" },
    { parentId, kind: "room", name: "B" },
  ]);

  const contact = { email: "a@example.org", phone: "1", website: "https://example.org" };
  const settings = { name: "Rathaus", kind: "building", aliases: "Hall", ...contact };
  expect(await updatePlaceAction({}, form({ placeId: id, ...settings }))).toEqual(done);
  expect(services.updatePlace).toHaveBeenLastCalledWith(database, access, queue, id, {
    ...settings,
    aliases: ["Hall"],
  });
  expect(await movePlaceAction({}, form({ placeId: id, parentId }))).toEqual(done);
  expect(services.updatePlace).toHaveBeenLastCalledWith(database, access, queue, id, { parentId });

  await expect(deletePlaceAction({}, form({ id }))).rejects.toThrow("redirect to /admin/places");
  expect(services.deletePlace).toHaveBeenCalledExactlyOnceWith(database, access, queue, id);
});

test("decisions about texts are passed on", async () => {
  for (const placeId of [id, ""]) {
    await decidePlaceTextAction({}, form({ text: "Aula", placeId }));
    expect(texts.decidePlaceText).toHaveBeenLastCalledWith(
      database,
      access,
      { text: "Aula", placeId: placeId || null },
      expect.any(Date),
    );
  }
  expect(await decidePlaceTextAction({}, form({ text: "…", placeId: id }))).toMatchObject({
    error: "invalid",
  });
  expect(texts.decidePlaceText).toHaveBeenCalledTimes(2);

  await undoPlaceTextAction({}, form({ id }));
  expect(texts.undoPlaceText).toHaveBeenCalledExactlyOnceWith(
    database,
    access,
    id,
    expect.any(Date),
  );
});

test("refusals are explained", async () => {
  expect(await createPlacesAction({}, form({ parentId, kind: "room", names: "" }))).toEqual({
    error: "invalid",
    fields: ["names"],
  });
  services.createPlaces.mockRejectedValueOnce(new PlaceNameTakenError("taken"));
  expect(await createPlacesAction({}, form({ parentId, kind: "room", names: "A" }))).toEqual({
    error: "placeNameTaken",
  });
  services.updatePlace.mockRejectedValueOnce(new PlaceMisfitError("misfit"));
  expect(await movePlaceAction({}, form({ placeId: id, parentId }))).toEqual({
    error: "placeMisfit",
  });
  services.deletePlace.mockRejectedValueOnce(new PlaceInUseError("used"));
  expect(await deletePlaceAction({}, form({ id }))).toEqual({ error: "placeInUse" });
});
