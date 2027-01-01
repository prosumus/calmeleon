import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

import { startTestDatabase, type TestDatabase } from "@calmeleon/db/testing";
import { afterAll, beforeAll, expect, test } from "vitest";

let database: TestDatabase;

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => {
  await database?.stop();
});

const entry = fileURLToPath(new URL("../../dist/main.js", import.meta.url));

test.each(["SIGTERM", "SIGINT"] as const)(
  "the built worker starts and stops on %s",
  async (signal) => {
    const child = spawn(process.execPath, [entry], {
      stdio: ["ignore", "pipe", "inherit"],
      env: { ...process.env, DATABASE_URL: database.url },
    });
    try {
      const exit = once(child, "exit");
      const messages: string[] = [];
      for await (const line of createInterface({ input: child.stdout })) {
        const { msg, level } = JSON.parse(line) as { msg: string; level: number };
        if (msg === "events published") continue; // Runs in the background, so at any time.
        // A warning or an error is shown in full, or a failure here could not be explained.
        messages.push(level > 30 ? line : msg);
        if (msg === "worker started") child.kill(signal);
      }

      expect(await exit).toEqual([0, null]);
      expect(messages).toEqual(["worker started", "stopping", "worker stopped"]);
    } finally {
      child.kill("SIGKILL");
    }
  },
);
