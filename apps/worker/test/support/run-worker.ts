import { pino } from "pino";

import { createFeedFetcher } from "../../src/feed/fetch-feed.ts";
import { startWorker } from "../../src/worker.ts";

// A worker for the end-to-end tests of the website: it may fetch feeds from this computer, which
// the real one refuses. Takes DATABASE_URL and ends with SIGTERM.
const worker = await startWorker({
  logger: pino({ name: "worker", level: "warn" }),
  databaseUrl: process.env["DATABASE_URL"]!,
  fetchFeed: createFeedFetcher({ allowedAddresses: ["127.0.0.1"] }),
  pollingIntervalSeconds: 0.5,
});
process.stdout.write("ready\n");
process.once("SIGTERM", () => void worker.stop());
