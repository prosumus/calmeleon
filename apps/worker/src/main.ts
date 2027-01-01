import { readDatabaseUrl } from "@calmeleon/db";
import { pino } from "pino";

import { startWorker } from "./worker.ts";

const logger = pino({ name: "worker" });

// Listen before starting, so that a signal during the start also ends in a clean stop.
const { promise: stopRequested, resolve: requestStop } = Promise.withResolvers<NodeJS.Signals>();
process.on("SIGTERM", requestStop);
process.on("SIGINT", requestStop);

const worker = await startWorker({ logger, databaseUrl: readDatabaseUrl(process.env) });
const signal = await stopRequested;
logger.info({ signal }, "stopping");
await worker.stop();
