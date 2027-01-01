import { createAccess } from "@calmeleon/core";
import { beforeEach, expect, test, vi } from "vitest";

import {
  changeRoleAction,
  createUserAction,
  grantRightAction,
  resetPasswordAction,
  setLockedAction,
  withdrawRightAction,
} from "./actions.ts";

const services = vi.hoisted(() => ({
  changeRole: vi.fn(),
  grantRight: vi.fn(),
  withdrawRight: vi.fn(),
}));
const accounts = vi.hoisted(() => ({
  createUser: vi.fn(),
  resetPassword: vi.fn(),
  setUserLocked: vi.fn(),
}));
const session = vi.hoisted(() => ({ requireSession: vi.fn() }));
vi.mock("../../server/rights.ts", () => services);
vi.mock("../../server/user-accounts.ts", () => accounts);
vi.mock("../../server/current-user.ts", () => session);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const database = {};
const access = createAccess({ userId: "admin", isAdmin: true, unitIds: [] });
const userId = "0b6f2f0e-7d4b-4c55-9d5f-0d1f4f1b7a10";
const unitId = "5a7c9a52-58a5-4c43-8f0d-0f5d3f0c8a11";

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  session.requireSession.mockResolvedValue({
    database,
    access,
    appUrl: "https://calendar.example.org",
  });
});

test.each([
  [grantRightAction, services.grantRight, { userId, unitId }],
  [withdrawRightAction, services.withdrawRight, { userId, unitId }],
  [changeRoleAction, services.changeRole, { userId, role: "admin" }],
])("the form is passed on with the rights of the sender", async (action, service, input) => {
  expect(await action({}, form({ ...input, $ACTION: "ignored" }))).toEqual({ result: undefined });
  expect(service).toHaveBeenCalledExactlyOnceWith(database, access, input);
});

test.each([
  [grantRightAction, services.grantRight, { userId, unitId: "all" }],
  [withdrawRightAction, services.withdrawRight, { userId }],
  [changeRoleAction, services.changeRole, { userId, role: "owner" }],
])("other values are refused", async (action, service, input) => {
  expect(await action({}, form(input))).toMatchObject({ error: "invalid" });
  expect(service).not.toHaveBeenCalled();
});

test("nothing happens without a login", async () => {
  session.requireSession.mockRejectedValue(new Error("redirect"));

  await expect(grantRightAction({}, form({ userId, unitId }))).rejects.toThrow("redirect");
  expect(services.grantRight).not.toHaveBeenCalled();
});

test.each([
  ["true", true],
  ["false", false],
])("a user is locked or unlocked: %s", async (value, isLocked) => {
  expect(await setLockedAction({}, form({ userId, isLocked: value }))).toEqual({});
  expect(accounts.setUserLocked).toHaveBeenCalledExactlyOnceWith(
    database,
    access,
    { userId, isLocked },
    expect.any(Date),
  );
});

test("a new user and a reset password give a link", async () => {
  const result = "https://calendar.example.org/login/password#ada.secret";
  accounts.createUser.mockResolvedValue({ username: "ada", secret: "secret" });
  accounts.resetPassword.mockResolvedValue({ username: "ada", secret: "secret" });

  expect(await createUserAction({}, form({ username: " ada ", name: " Ada " }))).toEqual({
    result,
  });
  expect(accounts.createUser).toHaveBeenCalledExactlyOnceWith(
    database,
    access,
    { username: "ada", name: "Ada" },
    expect.any(Date),
  );
  expect(await resetPasswordAction({}, form({ userId }))).toEqual({ result });
  expect(accounts.resetPassword).toHaveBeenCalledExactlyOnceWith(
    database,
    access,
    userId,
    expect.any(Date),
  );
});

test.each<Record<string, string>>([
  { username: "a b", name: "Ada" },
  { username: "ada", name: " " },
  {},
])("a user like %o is refused", async (input) => {
  expect(await createUserAction({}, form(input))).toEqual({
    error: "invalid",
    fields: expect.any(Array) as string[],
  });
  expect(await resetPasswordAction({}, form(input))).toEqual({ error: "invalid" });
  expect(accounts.createUser).not.toHaveBeenCalled();
});
