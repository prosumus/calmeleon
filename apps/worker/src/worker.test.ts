import { pino } from "pino";
import { expect, test } from "vitest";

import { startWorker } from "./worker.ts";

test("stopping twice stops once", async () => {
  const messages: string[] = [];
  const logger = pino(
    {},
    { write: (line: string) => messages.push((JSON.parse(line) as { msg: string }).msg) },
  );

  const worker = startWorker({ logger });
  await Promise.all([worker.stop(), worker.stop()]);

  expect(messages).toEqual(["worker started", "worker stopped"]);
});
