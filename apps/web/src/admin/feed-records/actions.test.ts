import { beforeEach, expect, test, vi } from "vitest";

import { NotFoundError } from "../../server/errors.ts";
import { linkFeedRecordAction } from "./actions.ts";

const services = vi.hoisted(() => ({
  linkFeedPlace: vi.fn(),
  linkFeedOrganizer: vi.fn(),
  linkFeedOrganizerPlace: vi.fn(),
}));
const session = vi.hoisted(() => ({ requireSession: vi.fn() }));
vi.mock("../../server/feed-records.ts", () => services);
vi.mock("../../server/current-user.ts", () => session);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const id = "0b6f2f0e-7d4b-4c55-9d5f-0d1f4f1b7a10";
const targetId = "5a7c9a52-58a5-4c43-8f0d-0f5d3f0c8a11";
const send = (values: Record<string, string>) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(values)) form.set(name, value);
  return linkFeedRecordAction({}, form);
};

beforeEach(() => {
  vi.resetAllMocks();
  session.requireSession.mockResolvedValue({ database: "db", access: "access" });
});

test("links a place, and removes the link of an organiser", async () => {
  expect(await send({ kind: "place", id, targetId })).toEqual({ result: undefined });
  expect(session.requireSession).toHaveBeenCalledWith("/admin/places");
  expect(services.linkFeedPlace).toHaveBeenCalledWith(
    "db",
    "access",
    { id, targetId },
    expect.any(Date),
  );
  await send({ kind: "organizer", id, targetId: "" });
  expect(session.requireSession).toHaveBeenCalledWith("/admin/units");
  expect(services.linkFeedOrganizer).toHaveBeenCalledWith(
    "db",
    "access",
    { id, targetId: null },
    expect.any(Date),
  );
  await send({ kind: "organizerPlace", id, targetId });
  expect(session.requireSession).toHaveBeenLastCalledWith("/admin/units");
  expect(services.linkFeedOrganizerPlace).toHaveBeenCalledWith(
    "db",
    "access",
    { id, targetId },
    expect.any(Date),
  );
});

test("explains what is wrong", async () => {
  expect(await send({ kind: "else", id, targetId })).toMatchObject({ error: "invalid" });
  services.linkFeedPlace.mockRejectedValue(new NotFoundError("gone"));
  expect(await send({ kind: "place", id, targetId })).toMatchObject({ error: "notFound" });
});
