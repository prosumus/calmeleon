import { pino } from "pino";

import { startWorker } from "./worker.ts";

const logger = pino({ name: "worker" });
const worker = startWorker({ logger });

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    logger.info({ signal }, "stopping");
    worker.stop().catch((error: unknown) => {
      logger.error(error, "worker did not stop cleanly");
      process.exitCode = 1;
    });
  });
}
