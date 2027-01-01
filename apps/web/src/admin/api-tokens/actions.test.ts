import { createAccess } from "@calmeleon/core";
import { beforeEach, expect, test, vi } from "vitest";

import { createTokenAction, revokeTokenAction } from "./actions.ts";

const services = vi.hoisted(() => ({ createApiToken: vi.fn(), revokeApiToken: vi.fn() }));
vi.mock("../../server/api-tokens.ts", () => services);
const session = vi.hoisted(() => ({ requireSession: vi.fn() }));
vi.mock("../../server/current-user.ts", () => session);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const database = {};
const access = createAccess({ userId: "ada", isAdmin: false, unitIds: [] });
const tokenId = "0b6f2f0e-7d4b-4c55-9d5f-0d1f4f1b7a10";

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  session.requireSession.mockResolvedValue({ database, access });
  services.createApiToken.mockResolvedValue({ secret: "calmeleon_secret" });
});

test("a new token is returned to be shown", async () => {
  const values = form({ name: "Webseite", validity: "unlimited" });

  expect(await createTokenAction({}, values)).toEqual({ result: "calmeleon_secret" });
  expect(services.createApiToken).toHaveBeenCalledExactlyOnceWith(database, access, {
    name: "Webseite",
    expiresAt: null,
  });
});

test("a token is revoked with the rights of the sender", async () => {
  expect(await revokeTokenAction({}, form({ tokenId }))).toEqual({ result: undefined });
  expect(services.revokeApiToken).toHaveBeenCalledExactlyOnceWith(
    database,
    access,
    tokenId,
    expect.any(Date),
  );
});

test("other values are refused", async () => {
  expect(await createTokenAction({}, form({ name: "", validity: "30" }))).toEqual({
    error: "invalid",
    fields: ["name"],
  });
  expect(await revokeTokenAction({}, form({ tokenId: "all" }))).toEqual({ error: "invalid" });
  expect(services.createApiToken).not.toHaveBeenCalled();
  expect(services.revokeApiToken).not.toHaveBeenCalled();
});
