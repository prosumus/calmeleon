import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import type { Logger } from "pino";

import type { Metrics } from "./metrics.ts";

export interface HealthServer {
  port: number;
  stop(): Promise<void>;
}

/**
 * Answers `GET /health` for the probes of Kubernetes. A process that hangs does not answer and is
 * restarted. Start it when the worker is ready. `GET /metrics` is for Prometheus.
 */
export async function startHealthServer(
  port: number,
  readMetrics: Metrics["read"],
  logger: Pick<Logger, "error">,
): Promise<HealthServer> {
  const server = createServer((request, response) => {
    if (request.url === "/metrics") {
      readMetrics().then(
        ({ contentType, text }) =>
          response.writeHead(200, { "Content-Type": contentType }).end(text),
        (error: unknown) => {
          logger.error({ err: error }, "metrics cannot be read");
          response.writeHead(503).end();
        },
      );
      return;
    }
    const found = request.url === "/health";
    response.writeHead(found ? 200 : 404, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ status: found ? "ok" : "not found" }));
  });
  server.listen(port);
  await once(server, "listening");
  return {
    port: (server.address() as AddressInfo).port,
    async stop() {
      server.close();
      server.closeAllConnections();
      await once(server, "close");
    },
  };
}
