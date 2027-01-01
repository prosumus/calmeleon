import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

import messages from "../../messages/de.json";
import { adminAreaPath, adminGroups, isAreaOpen } from "../../src/admin/areas.ts";
import {
  ADMIN,
  type LoginEnvironment,
  PASSWORD,
  SETUP_CODE,
  startLoginEnvironment,
} from "../support/login-environment.ts";
import { Visitor } from "../support/visitor.ts";
import { freePort, startWebServer, type WebServer } from "../support/web-server.ts";

// The built web process together with a real database.
let environment: LoginEnvironment;
let server: WebServer;
let visitor: Visitor;

const { errors } = messages.login;
const newPassword = "another password";

beforeAll(async () => {
  const port = await freePort();
  environment = await startLoginEnvironment(`http://127.0.0.1:${port}`);
  server = await startWebServer(port, environment.env);
  await environment.addUser("grace", { name: "Grace Hopper" });
});
afterAll(async () => {
  await server?.stop();
  await environment?.stop();
});
beforeEach(() => {
  visitor = new Visitor(server.url);
});

const idOf = async (username: string) =>
  (await environment.database.users.getByUsername(username))?.id ?? "";
/** What people see, without the scripts, which contain all texts. */
const visible = (html: string) => html.replaceAll(/<script.*?<\/script>/gs, "");
const textOf = async (response: Response) => visible(await response.text());
const pageText = async (path: string) => textOf(await visitor.request(path));
const areas = adminGroups.flatMap((group) => group.areas);

describe("the login", () => {
  test("returns to the requested page", async () => {
    const end = await visitor.logIn("Grace", "/admin/sources");

    expect(end.pathname).toBe("/admin/sources");
    expect(await pageText("/admin/sources")).toContain("Angemeldet als Grace Hopper");
    expect((await visitor.request("/login")).headers.get("location")).toBe("/admin");
  });

  test("never leads to another website", async () => {
    const end = await visitor.logIn("grace", "https://example.com/admin");

    expect(end.href).toBe(`${server.url}/admin`);
  });

  test.each([
    ["grace", "wrong password"],
    ["nobody", PASSWORD],
    ["not a name", PASSWORD],
  ])("is refused for %s with %s, always with the same message", async (username, password) => {
    const response = await visitor.submit("/login", { username, password });

    expect(response.status).toBe(200);
    const text = await textOf(response);
    expect(text).toContain(errors.wrongLogin);
    expect(text).not.toContain(password);
    expect((await visitor.request("/admin")).status).toBe(307);
  });

  test("is refused when another website sends the form", async () => {
    const other = new Visitor(server.url, { origin: "https://example.com" });

    const response = await other.submit("/login", { username: "grace", password: PASSWORD });

    expect(response.status).toBe(500);
    expect(other.cookie).toBe("");
  });

  test("is closed to an address after too many failures", async () => {
    const attacker = new Visitor(server.url, { "x-forwarded-for": "192.0.2.1" });
    const guess = async (password: string) =>
      textOf(await attacker.submit("/login", { username: "grace", password }));
    await Promise.all(Array.from({ length: 30 }, () => guess("wrong password")));

    expect(await guess(PASSWORD)).toContain(errors.tooMany);
    expect((await visitor.logIn("grace")).pathname).toBe("/admin");
  });

  test("ends with the logout, also for a copied cookie", async () => {
    await visitor.logIn("grace");
    const { cookie } = visitor;
    const adminWith = (value: string) =>
      fetch(`${server.url}/admin`, { headers: { cookie: value }, redirect: "manual" });
    expect((await adminWith(cookie)).status).toBe(200);

    const response = await visitor.request("/logout", { method: "POST" });

    expect(response.status).toBe(303);
    expect((await visitor.request("/admin")).status).toBe(307);
    expect((await adminWith(cookie)).status).toBe(307);
  });

  test("opens no address of Better Auth", async () => {
    for (const path of ["sign-up/email", "sign-in/username", "reset-password"]) {
      const response = await visitor.request(`/api/auth/${path}`, { method: "POST" });
      expect(response.status).toBe(404);
    }
  });
});

describe("the own password", () => {
  const change = (who: Visitor, current: string) =>
    who.submit("/admin/password", { current, password: newPassword, repeat: newPassword });

  test("is changed with the current one, and logs out everywhere else", async () => {
    const username = `p${randomUUID().slice(0, 8)}`;
    await environment.addUser(username);
    const elsewhere = new Visitor(server.url);
    await Promise.all([visitor.logIn(username), elsewhere.logIn(username)]);

    expect(await textOf(await change(visitor, "wrong password"))).toContain(errors.wrongPassword);
    expect((await elsewhere.request("/admin")).status).toBe(200);

    expect(await textOf(await change(visitor, PASSWORD))).toContain(messages.login.change.done);
    expect((await visitor.request("/admin")).status).toBe(200);
    expect((await elsewhere.request("/admin")).status).toBe(307);
    expect((await elsewhere.logIn(username)).pathname).toBe("/login");
    expect((await elsewhere.logIn(username, "/admin", newPassword)).pathname).toBe("/admin");
  });

  test("needs a login", async () => {
    const response = await visitor.request("/admin/password");
    expect(response.headers.get("location")).toBe("/login?next=%2Fadmin%2Fpassword");
  });
});

describe("a new installation", () => {
  async function install(env: Record<string, string>) {
    const port = await freePort();
    const fresh = await startLoginEnvironment(`http://127.0.0.1:${port}`, { isSetUp: false });
    const web = await startWebServer(port, { ...fresh.env, ...env });
    return {
      url: web.url,
      database: fresh.database,
      stop: async () => {
        await web.stop();
        await fresh.stop();
      },
    };
  }

  test("gets its first admin from whoever knows the setup code", async () => {
    const { url, database, stop } = await install({});
    try {
      const installer = new Visitor(url);
      const setUp = (code: string) =>
        installer.submit("/login", { code, password: newPassword, repeat: newPassword });

      expect(await textOf(await setUp("a wrong setup code"))).toContain(errors.wrongCode);
      expect(await database.users.list()).toEqual([]);

      const response = await setUp(SETUP_CODE);
      expect(new URL(response.headers.get("location") ?? "", url).pathname).toBe("/admin");
      expect(await textOf(await installer.request("/admin/users"))).toContain(
        "Angemeldet als admin",
      );
      expect(await database.users.list()).toMatchObject([{ username: ADMIN, role: "admin" }]);

      const next = new Visitor(url);
      expect(await textOf(await next.request("/login"))).not.toContain(messages.login.setup.code);
      expect((await next.logIn(ADMIN, "/admin", newPassword)).pathname).toBe("/admin");
    } finally {
      await stop();
    }
  });

  test("stays closed without a setup code", async () => {
    const { url, stop } = await install({ SETUP_CODE: "" });
    try {
      const html = await textOf(await new Visitor(url).request("/login"));
      expect(html).toContain(messages.login.setup.noCode);
      expect(html).not.toContain("<form");
    } finally {
      await stop();
    }
  });
});

describe("the administration", () => {
  test.each(areas)("asks for a login before it shows %s", async (area) => {
    const path = adminAreaPath(area);
    const response = await visitor.request(path);

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(`/login?${new URLSearchParams({ next: path })}`);
  });

  test("shows every area to an admin, in German", async () => {
    await visitor.logIn(ADMIN);
    for (const area of areas) {
      const html = await pageText(adminAreaPath(area));

      expect(html).toContain(`<title>${messages.admin.areas[area].title} – calmeleon</title>`);
      expect(html).not.toContain(messages.admin.forbidden);
    }
  });

  test("closes some areas to everybody else", async () => {
    await visitor.logIn("grace");
    for (const area of areas) {
      const isOpen = isAreaOpen(area, { isAdmin: false });
      expect((await pageText(adminAreaPath(area))).includes(messages.admin.forbidden)).toBe(
        !isOpen,
      );
    }
    expect(await pageText(`/admin/users/${await idOf(ADMIN)}`)).toContain(messages.admin.forbidden);
  });

  test("answers 404 for a user who does not exist", async () => {
    await visitor.logIn(ADMIN);

    for (const id of ["00000000-0000-4000-8000-000000000000", "nobody"]) {
      expect(await pageText(`/admin/users/${id}`)).toContain("Seite nicht gefunden");
    }
  });
});
