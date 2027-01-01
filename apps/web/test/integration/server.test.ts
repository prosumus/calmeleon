import { afterAll, beforeAll, expect, test } from "vitest";

import { adminAreaPath, adminGroups } from "../../src/admin/areas.ts";
import { freePort, startWebServer, type WebServer } from "../support/web-server.ts";

// The web process without any settings: only the public website.
let server: WebServer;

const settings = ["DATABASE_URL", "APP_URL", "AUTH_SECRET", "SETUP_CODE"];

beforeAll(async () => {
  const none = Object.fromEntries(settings.map((name) => [name, ""]));
  server = await startWebServer(await freePort(), none);
});
afterAll(() => server?.stop());

test("the web process answers the health endpoint", async () => {
  const response = await fetch(`${server.url}/api/health`);

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
});

test("the start page is served in German", async () => {
  const response = await fetch(server.url);
  const html = await response.text();

  expect(response.status).toBe(200);
  expect(html).toContain('<html lang="de">');
  expect(html).toContain("Es sind noch keine Veranstaltungen veröffentlicht.");
  expect(html).toMatch(/Heute ist (\p{L}+tag|Mittwoch), \d{1,2}\. \p{L}+ \d{4}\./u);
});

test("the API describes itself and says that there is no database", async () => {
  const document = await fetch(`${server.url}/api/v1/openapi.json`);
  expect(document.status).toBe(200);
  expect(await document.json()).toMatchObject({ openapi: "3.1.0" });

  const events = await fetch(`${server.url}/api/v1/events`);
  expect(events.status).toBe(503);
  expect(await events.json()).toMatchObject({ code: "unavailable" });
  expect((await fetch(`${server.url}/feeds/events.ics`)).status).toBe(503);
});

test.each(["/admin", ...adminGroups.flatMap((group) => group.areas).map(adminAreaPath)])(
  "%s is closed",
  async (path) => {
    const response = await fetch(server.url + path, { redirect: "manual" });

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toMatch(/^\/login(\?|$)/);
  },
);

test("the login says that it is not set up", async () => {
  const page = await fetch(`${server.url}/login`);
  expect(await page.text()).toContain("Die Anmeldung ist auf diesem Server nicht eingerichtet.");

  expect((await fetch(`${server.url}/logout`, { method: "POST" })).status).toBe(404);
  expect((await fetch(`${server.url}/api/auth/get-session`)).status).toBe(404);
});

test("an unknown address is answered in German", async () => {
  const response = await fetch(`${server.url}/nirgendwo`);

  expect(response.status).toBe(404);
  expect(await response.text()).toContain("Seite nicht gefunden");
});
