import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";

import messages from "../../messages/de.json";
import { adminAreaPath, adminGroups, isAreaOpen } from "../../src/admin/areas.ts";
import {
  ADMIN,
  type LoginEnvironment,
  startLoginEnvironment,
} from "../support/login-environment.ts";
import { Visitor } from "../support/visitor.ts";
import { freePort, startWebServer, type WebServer } from "../support/web-server.ts";

// The built web process together with a real database and a local identity provider.
let environment: LoginEnvironment;
let server: WebServer;
let visitor: Visitor;

beforeAll(async () => {
  const port = await freePort();
  environment = await startLoginEnvironment(`http://127.0.0.1:${port}`);
  server = await startWebServer(port, environment.env);
});
afterAll(async () => {
  await server?.stop();
  await environment?.stop();
});
beforeEach(() => {
  visitor = new Visitor(server.url);
});

const userNamed = async (login: string) => {
  const users = await environment.database.users.list();
  return users.find(({ email }) => email === `${login}@example.org`);
};
/** What a page shows, without the scripts, which contain all texts. */
const pageText = async (path: string) =>
  (await (await visitor.request(path)).text()).replaceAll(/<script.*?<\/script>/gs, "");
const areas = adminGroups.flatMap((group) => group.areas);

describe("the login", () => {
  test("creates the user and returns to the requested page", async () => {
    environment.identityProvider.people.set("grace", {
      name: "Grace Hopper",
      email: "Grace@example.org",
      email_verified: true,
    });

    const end = await visitor.logIn("grace", "/admin/sources");

    expect(end.pathname).toBe("/admin/sources");
    expect(await pageText("/admin/sources")).toContain("Angemeldet als Grace Hopper");
    expect(await userNamed("grace")).toMatchObject({ name: "Grace Hopper", role: "user" });
    expect((await visitor.request("/login")).headers.get("location")).toBe("/admin");
  });

  test("keeps the user and takes over a new name and address", async () => {
    const { people } = environment.identityProvider;
    people.set("lin", { name: "Lin", email: "lin@example.org", email_verified: true });
    await visitor.logIn("lin");
    const before = await userNamed("lin");

    people.set("lin", { name: "Lin Lanying", email: "lanying@example.org", email_verified: true });
    await new Visitor(server.url).logIn("lin");

    expect(await userNamed("lanying")).toMatchObject({ id: before?.id, name: "Lin Lanying" });
  });

  test("gives nobody the account of another person with the same address", async () => {
    await visitor.logIn("first");
    environment.identityProvider.people.set("second", {
      name: "Second",
      email: "first@example.org",
      email_verified: true,
    });

    const end = await new Visitor(server.url).logIn("second");

    expect(end.pathname + end.search).toBe("/login?error=account_not_linked");
    expect(await userNamed("first")).toMatchObject({ name: "first" });
  });

  test("needs an address", async () => {
    environment.identityProvider.people.set("nobody", { name: "Nobody" });

    const end = await visitor.logIn("nobody");

    expect(end.search).toBe("?error=email_not_found");
    expect(await pageText(end.href)).toContain(messages.login.errors.email);
  });

  test("never leads to another website", async () => {
    const end = await visitor.logIn("grace", "https://example.com/admin");

    expect(end.href).toBe(`${server.url}/admin`);
  });

  test("is refused when it was not started here", async () => {
    const response = await visitor.request("/api/auth/callback/oidc?code=stolen&state=made-up");

    expect(response.headers.get("location")).toMatch(/\/login\?error=/);
    expect((await visitor.request("/admin")).status).toBe(307);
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
});

describe("admins from the settings", () => {
  test("get their role when they log in", async () => {
    await visitor.logIn(ADMIN);

    const admin = await userNamed(ADMIN);
    expect(admin?.role).toBe("admin");
    expect(await environment.database.auditLog.listByTarget("User", admin?.id ?? "")).toEqual([
      expect.objectContaining({ action: "user.role-changed", actorId: null }),
    ]);
  });

  test("need a verified address", async () => {
    const port = await freePort();
    const other = await startLoginEnvironment(`http://127.0.0.1:${port}`);
    const otherServer = await startWebServer(port, other.env);
    try {
      other.identityProvider.people.set(ADMIN, {
        name: "Impostor",
        email: `${ADMIN}@example.org`,
        email_verified: false,
      });
      await new Visitor(otherServer.url).logIn(ADMIN);

      expect(await other.database.users.list()).toMatchObject([{ name: "Impostor", role: "user" }]);
    } finally {
      await otherServer.stop();
      await other.stop();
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
    const admin = await userNamed(ADMIN);
    expect(await pageText(`/admin/users/${admin?.id}`)).toContain(messages.admin.forbidden);
  });

  test("answers 404 for a user who does not exist", async () => {
    await visitor.logIn(ADMIN);

    for (const id of ["00000000-0000-4000-8000-000000000000", "nobody"]) {
      expect(await pageText(`/admin/users/${id}`)).toContain("Seite nicht gefunden");
    }
  });
});
