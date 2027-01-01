import { readDatabaseUrl } from "@calmeleon/db";
import { pino } from "pino";

import { startHealthServer } from "./health-server.ts";
import { startWorker } from "./worker.ts";

const logger = pino({ name: "worker" });

// Listen before starting, so that a signal during the start also ends in a clean stop.
const { promise: stopRequested, resolve: requestStop } = Promise.withResolvers<NodeJS.Signals>();
process.on("SIGTERM", requestStop);
process.on("SIGINT", requestStop);

const worker = await startWorker({ logger, databaseUrl: readDatabaseUrl(process.env) });
const healthPort = Number(process.env["HEALTH_PORT"] ?? 0);
const health = healthPort
  ? await startHealthServer(healthPort, worker.readMetrics, logger)
  : undefined;
const signal = await stopRequested;
logger.info({ signal }, "stopping");
await worker.stop();
await health?.stop();
