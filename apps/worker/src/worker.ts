import { DEFAULT_TIME_ZONE } from "@calmeleon/core";
import type { Logger } from "pino";

export interface Worker {
  /** Finishes running work and releases everything. Safe to call more than once. */
  stop(): Promise<void>;
}

/** Starts the worker. It has no jobs yet and only stays alive until it is stopped. */
export function startWorker({ logger }: { logger: Logger }): Worker {
  const keepAlive = setInterval(() => undefined, 60_000);
  let stopped: Promise<void> | undefined;
  logger.info({ defaultTimeZone: DEFAULT_TIME_ZONE }, "worker started");

  return {
    stop() {
      stopped ??= Promise.resolve().then(() => {
        clearInterval(keepAlive);
        logger.info("worker stopped");
      });
      return stopped;
    },
  };
}
