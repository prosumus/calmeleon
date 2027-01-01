import { extname } from "node:path";

import { readDatabaseUrl } from "@calmeleon/db";
import { pino } from "pino";

import { startHealthServer } from "./health-server.ts";
import { startWorker } from "./worker.ts";

const logger = pino({ name: "worker" });

// Listen before starting, so that a signal during the start also ends in a clean stop.
const { promise: stopRequested, resolve: requestStop } = Promise.withResolvers<NodeJS.Signals>();
process.on("SIGTERM", requestStop);
process.on("SIGINT", requestStop);

const modelDirectory = process.env["MODEL_DIR"];
const googleKey = process.env["GOOGLE_MAPS_API_KEY"];
const worker = await startWorker({
  logger,
  databaseUrl: readDatabaseUrl(process.env),
  // The process with the model is next to this file, as source and after the build.
  model: modelDirectory
    ? {
        directory: modelDirectory,
        entry: new URL(`./embed${extname(import.meta.url)}`, import.meta.url),
      }
    : undefined,
  geocoding: googleKey
    ? {
        apiKey: googleKey,
        keepCoordinates: process.env["KEEP_GOOGLE_COORDINATES"] === "true",
      }
    : undefined,
});
const healthPort = Number(process.env["HEALTH_PORT"] ?? 0);
const health = healthPort
  ? await startHealthServer(healthPort, worker.readMetrics, logger)
  : undefined;
const signal = await stopRequested;
logger.info({ signal }, "stopping");
await worker.stop();
await health?.stop();
