import { beforeEach, expect, test, vi } from "vitest";

import { LoginError } from "../server/errors.ts";
import { changePasswordAction, logInAction, setPasswordAction, setUpAction } from "./actions.ts";

const services = vi.hoisted(() => ({
  logIn: vi.fn(),
  setUpAdmin: vi.fn(),
  setPasswordByLink: vi.fn(),
  changeOwnPassword: vi.fn(),
  getRuntime: vi.fn(),
}));
vi.mock("../server/login.ts", () => services);
vi.mock("../server/setup.ts", () => services);
vi.mock("../server/passwords.ts", () => services);
vi.mock("../server/runtime.ts", () => services);
vi.mock("../server/current-user.ts", () => ({
  requireSession: () => Promise.resolve({ access: "own access" }),
}));
vi.mock("next/headers", () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect to ${path}`);
  },
}));

const runtime = {};
const password = "a new password";

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
}

beforeEach(() => {
  vi.resetAllMocks();
  services.getRuntime.mockReturnValue(runtime);
});

test("the login leads to the requested page", async () => {
  const values = { username: " ada ", password: " with spaces ", next: "/admin/sources" };

  await expect(logInAction({}, form(values))).rejects.toThrow("redirect to /admin/sources");
  expect(services.logIn).toHaveBeenCalledExactlyOnceWith(runtime, expect.any(Headers), {
    username: "ada",
    password: " with spaces ",
  });
});

test("a failed login keeps the user name, but not the password", async () => {
  services.logIn.mockRejectedValue(new LoginError("wrongLogin"));

  expect(await logInAction({}, form({ username: "ada", password: "x" }))).toEqual({
    error: "wrongLogin",
    username: "ada",
  });
});

test("the setup passes on the code and leads into the administration", async () => {
  const values = form({ code: " code ", password, repeat: password });

  await expect(setUpAction({}, values)).rejects.toThrow("redirect to /admin");
  expect(services.setUpAdmin).toHaveBeenCalledExactlyOnceWith(runtime, expect.any(Headers), {
    code: "code",
    password,
  });
});

test("the secret of a link is passed on", async () => {
  const values = form({ secret: "s", password, repeat: password });

  await expect(setPasswordAction({}, values)).rejects.toThrow("redirect to /admin");
  expect(services.setPasswordByLink).toHaveBeenCalledExactlyOnceWith(
    runtime,
    expect.any(Headers),
    { secret: "s", password },
    expect.any(Date),
  );
});

test("the own password is changed with the own rights", async () => {
  const values = form({ current: "old", password, repeat: password });

  expect(await changePasswordAction({}, values)).toEqual({ isDone: true });
  expect(services.changeOwnPassword).toHaveBeenCalledExactlyOnceWith(
    runtime,
    "own access",
    expect.any(Headers),
    { current: "old", password },
  );
});

test.each([
  [{ password: "too short", repeat: "too short" }, "length"],
  [{ password: "x".repeat(129), repeat: "x".repeat(129) }, "length"],
  [{}, "length"],
  [{ password, repeat: "another password" }, "mismatch"],
])("new passwords are checked first: %o", async (values, error) => {
  expect(await setUpAction({}, form(values))).toEqual({ error });
  expect(await setPasswordAction({}, form(values))).toEqual({ error });
  expect(await changePasswordAction({}, form(values))).toEqual({ error });
  expect(services.setUpAdmin).not.toHaveBeenCalled();
});

test("nothing works without the settings, and other errors are not hidden", async () => {
  services.logIn.mockRejectedValue(new Error("broken"));
  await expect(logInAction({}, form({}))).rejects.toThrow("broken");

  services.getRuntime.mockReturnValue(null);
  expect(await logInAction({}, form({}))).toEqual({ error: "failed", username: "" });
});
