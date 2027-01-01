import { once } from "node:events";
import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";

export interface FeedServer extends AsyncDisposable {
  /** Such as `http://127.0.0.1:40000`, without a slash at the end. */
  origin: string;
}

/** Serves feeds on a free local port. Start one per test with `await using`. */
export async function startFeedServer(
  listener: RequestListener,
  host = "127.0.0.1",
): Promise<FeedServer> {
  const server = createServer(listener).listen(0, host);
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;

  return {
    origin: `http://${host}:${port}`,
    async [Symbol.asyncDispose]() {
      const closed = once(server, "close");
      server.close();
      server.closeAllConnections();
      await closed;
    },
  };
}
