import { randomUUID } from "node:crypto";

import { type Access, AccessDeniedError } from "@calmeleon/core";
import { openJobQueue } from "@calmeleon/db";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { createApiToken } from "../../src/server/api-tokens.ts";
import { readAuthSettings } from "../../src/server/auth-settings.ts";
import {
  LoginError,
  NotFoundError,
  OwnAccountError,
  UsernameTakenError,
} from "../../src/server/errors.ts";
import { identify, identityOf } from "../../src/server/identity.ts";
import { logIn } from "../../src/server/login.ts";
import { changeOwnPassword, setPasswordByLink } from "../../src/server/passwords.ts";
import { createRuntime, type Runtime } from "../../src/server/runtime.ts";
import { isSetupOpen, setUpAdmin } from "../../src/server/setup.ts";
import { createUser, resetPassword, setUserLocked } from "../../src/server/user-accounts.ts";
import {
  ADMIN,
  type LoginEnvironment,
  PASSWORD,
  SETUP_CODE,
  startLoginEnvironment,
} from "../support/login-environment.ts";

// The service functions against a real database.
const now = new Date("2027-02-01T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const password = "a new password";

let environment: LoginEnvironment;
let db: LoginEnvironment["database"];
let runtime: Runtime;
let admin: Access;

beforeAll(async () => {
  environment = await startLoginEnvironment("http://127.0.0.1:1");
  db = environment.database;
  // It connects on first use, which does not happen here.
  const queue = openJobQueue({ url: environment.databaseServer.url, onError: () => {} });
  runtime = createRuntime(db, queue, readAuthSettings(environment.env)!);
  admin = await accessOf(ADMIN);
});
afterAll(() => environment?.stop());

const headers = new Headers();
const newName = () => `p${randomUUID().slice(0, 8)}`;
const userNamed = async (username: string) => (await db.users.getByUsername(username))!;
const accessOf = async (username: string) =>
  (await identityOf(db, (await userNamed(username)).id))!.access;
const failure = (key: LoginError["key"]) => new LoginError(key);
const logInAs = (username: string, secret: string) =>
  logIn(runtime, headers, { username, password: secret });
const actionsOn = async (id: string) =>
  (await db.auditLog.listByTarget("User", id)).map(({ action }) => action);

/** Opens a session and returns the headers that belong to it. */
async function openSession(username: string): Promise<Headers> {
  const response = await runtime.auth.api.signInUsername({
    body: { username, password: PASSWORD },
    asResponse: true,
  });
  const cookies = response.headers.getSetCookie().map((cookie) => cookie.split(";")[0]);
  return new Headers({ cookie: cookies.join("; ") });
}

describe("a new user", () => {
  const create = (username = newName()) => createUser(db, admin, { username, name: "Ada" }, now);

  test("has no rights and chooses the password with the link, once", async () => {
    const { username, secret } = await create();
    const user = await userNamed(username);
    expect(user).toMatchObject({ name: "Ada", role: "user" });
    await expect(logInAs(username, password)).rejects.toEqual(failure("wrongLogin"));

    await setPasswordByLink(runtime, headers, { secret, password }, now);

    await logInAs(username, password);
    await expect(
      setPasswordByLink(runtime, headers, { secret, password: "one more password" }, now),
    ).rejects.toEqual(failure("link"));
    expect(await actionsOn(user.id)).toEqual(["user.created", "user.password-set"]);
  });

  test("can use the link for 7 days", async () => {
    const { secret } = await create();
    const at = (time: number) =>
      setPasswordByLink(runtime, headers, { secret, password }, new Date(now.getTime() + time));

    await expect(at(7 * DAY)).rejects.toEqual(failure("link"));
    await at(7 * DAY - 1);
  });

  test("can use the link only once, even at the same time", async () => {
    const { secret } = await create();
    const results = await Promise.allSettled(
      [1, 2, 3].map(() => setPasswordByLink(runtime, headers, { secret, password }, now)),
    );

    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
  });

  test("needs a name nobody has, whatever the case", async () => {
    const { username } = await create();

    await expect(create(username.toUpperCase())).rejects.toThrow(UsernameTakenError);
  });

  test("leaves neither secrets nor passwords in the database", async () => {
    const { username, secret } = await create();
    const { id } = await userNamed(username);
    const log = async () => JSON.stringify(await db.auditLog.listByTarget("User", id));
    expect(await db.passwordLinks.use(secret, now)).toBeNull();

    await setPasswordByLink(runtime, headers, { secret, password }, now);

    expect(await log()).not.toContain(secret);
    expect(await log()).not.toContain(password);
    expect(await db.passwords.getHash(id)).not.toContain(password);
  });
});

describe("a reset", () => {
  test("ends the old password, all sessions and earlier links at once", async () => {
    const username = newName();
    const userId = await environment.addUser(username);
    const session = await openSession(username);
    expect(await identify(runtime, session, now)).toMatchObject({ user: { id: userId } });

    const first = await resetPassword(db, admin, userId, now);
    const second = await resetPassword(db, admin, userId, now);

    expect(await identify(runtime, session, now)).toBeNull();
    await expect(logInAs(username, PASSWORD)).rejects.toEqual(failure("wrongLogin"));
    const use = (secret: string) => setPasswordByLink(runtime, headers, { secret, password }, now);
    await expect(use(first.secret)).rejects.toEqual(failure("link"));
    await use(second.secret);
    await logInAs(username, password);
  });
});

describe("a lock", () => {
  test("ends sessions and API tokens at once, until it is lifted", async () => {
    const username = newName();
    const userId = await environment.addUser(username);
    const session = await openSession(username);
    const input = { name: "Website", expiresAt: null };
    const { secret } = await createApiToken(db, await accessOf(username), input);
    const token = new Headers({ authorization: `Bearer ${secret}` });
    const lock = (isLocked: boolean) => setUserLocked(db, admin, { userId, isLocked }, now);

    await lock(true);
    await lock(true);
    expect(await identify(runtime, session, now)).toBeNull();
    expect(await identify(runtime, token, now)).toBeNull();
    await expect(logInAs(username, PASSWORD)).rejects.toEqual(failure("locked"));
    await expect(logInAs(username, "wrong password")).rejects.toEqual(failure("wrongLogin"));

    await lock(false);
    await logInAs(username, PASSWORD);
    expect(await identify(runtime, token, now)).not.toBeNull();
    expect(await actionsOn(userId)).toEqual(["user.locked", "user.unlocked"]);
  });

  test("closes links, old and new", async () => {
    const { username, secret } = await createUser(
      db,
      admin,
      { username: newName(), name: "Ada" },
      now,
    );
    const { id: userId } = await userNamed(username);
    await setUserLocked(db, admin, { userId, isLocked: true }, now);
    const { secret: later } = await resetPassword(db, admin, userId, now);

    for (const each of [secret, later]) {
      await expect(
        setPasswordByLink(runtime, headers, { secret: each, password }, now),
      ).rejects.toEqual(failure("link"));
    }
  });
});

test("only admins manage users, and not themselves", async () => {
  const username = newName();
  const userId = await environment.addUser(username);
  const user = await accessOf(username);
  const attempts = (access: Access, id: string) => [
    () => resetPassword(db, access, id, now),
    () => setUserLocked(db, access, { userId: id, isLocked: true }, now),
  ];

  await expect(createUser(db, user, { username: newName(), name: "Ada" }, now)).rejects.toThrow(
    AccessDeniedError,
  );
  for (const attempt of attempts(user, admin.userId)) {
    await expect(attempt()).rejects.toThrow(AccessDeniedError);
  }
  for (const attempt of attempts(admin, admin.userId)) {
    await expect(attempt()).rejects.toThrow(OwnAccountError);
  }
  for (const attempt of attempts(admin, randomUUID())) {
    await expect(attempt()).rejects.toThrow(NotFoundError);
  }
  expect(await db.passwords.getHash(userId)).not.toBeNull();
});

test("the own password needs the current one", async () => {
  const username = newName();
  await environment.addUser(username);
  const access = await accessOf(username);
  const change = (current: string) =>
    changeOwnPassword(runtime, access, headers, { current, password });

  await expect(change("wrong password")).rejects.toEqual(failure("wrongPassword"));
  await change(PASSWORD);
  await logInAs(username, password);
});

describe("the setup", () => {
  const setUp = (code: string, changes: Partial<Runtime["settings"]> = {}) =>
    setUpAdmin({ ...runtime, settings: { ...runtime.settings, ...changes } }, headers, {
      code,
      password,
    });

  test("is closed while an admin can log in, even with the code", async () => {
    expect(await isSetupOpen(db)).toBe(false);
    await expect(setUp(SETUP_CODE)).rejects.toEqual(failure("alreadySetUp"));
    await logInAs(ADMIN, PASSWORD);
  });

  test("opens again with the documented way to recover a lost password", async () => {
    await environment.databaseServer.execute(
      `DELETE FROM "Account" WHERE "userId" IN (SELECT "id" FROM "User" WHERE "role" = 'admin')`,
    );
    const before = await userNamed(ADMIN);

    expect(await isSetupOpen(db)).toBe(true);
    await expect(setUp("wrong")).rejects.toEqual(failure("wrongCode"));
    await expect(setUp("", { setupCode: null })).rejects.toEqual(failure("wrongCode"));
    await setUp(SETUP_CODE);

    expect((await userNamed(ADMIN)).id).toBe(before.id);
    await logInAs(ADMIN, password);
    expect(await isSetupOpen(db)).toBe(false);
  });
});
