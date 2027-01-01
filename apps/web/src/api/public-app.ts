import { getDatabase } from "../server/database.ts";
import { getRuntime } from "../server/runtime.ts";
import { createApp } from "./app.ts";

const app = createApp(getDatabase, getRuntime);

/** Answers a request that Next.js has received. */
export const answerRequest = ({ url, method, headers, body, signal }: Request) =>
  // Next.js has its own kind of request, which Node.js cannot copy. The limit of the body does.
  app.fetch(new Request(url, { method, headers, body, signal, duplex: "half" } as RequestInit));
