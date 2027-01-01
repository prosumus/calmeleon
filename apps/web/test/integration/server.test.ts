import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, expect, test, vi } from "vitest";

import messages from "../../messages/de.json";
import { adminGroups } from "../../src/admin/areas.ts";

const entry = fileURLToPath(new URL("../../.next/standalone/apps/web/server.js", import.meta.url));

let server: ChildProcess;
let baseUrl: string;

async function freePort(): Promise<number> {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const address = probe.address();
  probe.close();
  await once(probe, "close");
  if (address === null || typeof address === "string") throw new Error("no port");
  return address.port;
}

beforeAll(async () => {
  const port = await freePort();
  baseUrl = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [entry], {
    env: { ...process.env, NODE_ENV: "production", HOSTNAME: "127.0.0.1", PORT: String(port) },
    stdio: ["ignore", "ignore", "inherit"],
  });
  await vi.waitFor(
    async () => {
      if (server.exitCode !== null) throw new Error("the web process has ended");
      await fetch(baseUrl);
    },
    { timeout: 30_000, interval: 100 },
  );
});

afterAll(async () => {
  if (server.exitCode !== null) return;
  const exit = once(server, "exit");
  server.kill("SIGTERM");
  await exit;
});

test("the web process answers the health endpoint", async () => {
  const response = await fetch(`${baseUrl}/api/health`);

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
});

test("the start page is served in German", async () => {
  const response = await fetch(baseUrl);
  const html = await response.text();

  expect(response.status).toBe(200);
  expect(html).toContain('<html lang="de">');
  expect(html).toContain("Es sind noch keine Veranstaltungen veröffentlicht.");
  expect(html).toMatch(/Heute ist (\p{L}+tag|Mittwoch), \d{1,2}\. \p{L}+ \d{4}\./u);
});

test.each(adminGroups.flatMap((group) => group.areas))(
  "the administration area %s is served in German",
  async (area) => {
    const response = await fetch(`${baseUrl}/admin/${area}`);

    expect(response.status).toBe(200);
    expect(await response.text()).toContain(
      `<title>${messages.admin.areas[area].title} – calmeleon</title>`,
    );
  },
);

test("an unknown address is answered in German", async () => {
  const response = await fetch(`${baseUrl}/nirgendwo`);

  expect(response.status).toBe(404);
  expect(await response.text()).toContain("Seite nicht gefunden");
});
