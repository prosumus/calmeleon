import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { pino } from "pino";

import { createFeedFetcher } from "../../src/feed/fetch-feed.ts";
import { startWorker } from "../../src/worker.ts";

/** Answers every query as Google would, with one address. */
const google = createServer((_request, response) => {
  const component = (long_name: string, type: string) => ({ long_name, types: [type] });
  const found = {
    formatted_address: "Schulstraße 2, 12345 Musterstadt, Musterland",
    place_id: "ChIJ-school",
    address_components: [component("2", "street_number"), component("Schulstraße", "route")],
    geometry: { location: { lat: 50.5, lng: 11.25 } },
  };
  response.end(JSON.stringify({ status: "OK", results: [found] }));
}).listen(0, "127.0.0.1");
await once(google, "listening");
const { port } = google.address() as AddressInfo;

// A worker for the end-to-end tests of the website: it may fetch feeds from this computer, which
// the real one refuses, and never asks Google. Takes DATABASE_URL and ends with SIGTERM.
const worker = await startWorker({
  logger: pino({ name: "worker", level: "warn" }),
  databaseUrl: process.env["DATABASE_URL"]!,
  fetchFeed: createFeedFetcher({ allowedAddresses: ["127.0.0.1"] }),
  geocoding: {
    apiKey: "test",
    keepCoordinates: true,
    endpoint: `http://127.0.0.1:${port}/`,
  },
  pollingIntervalSeconds: 0.5,
});
process.stdout.write("ready\n");
process.once("SIGTERM", () => {
  google.close();
  void worker.stop();
});
