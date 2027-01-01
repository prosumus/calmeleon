import { once } from "node:events";
import type { LookupFunction } from "node:net";

import { normaliseFeedUrl } from "@calmeleon/db";
import got, { MaxRedirectsError, type Response } from "got";
import { RequestFilteringHttpAgent, RequestFilteringHttpsAgent } from "request-filtering-agent";

import { decodeFeed } from "./decode-feed.ts";
import { FeedError } from "./feed-error.ts";

/** What the server said about the last version, sent back to ask for changes only. */
export interface FeedValidators {
  etag: string | null;
  lastModified: string | null;
}

export type FeedDownload =
  | { status: "unchanged" }
  /** Store the validators only after the text was processed; otherwise a failed run is never repeated. */
  | ({ status: "downloaded"; text: string } & FeedValidators);

export interface FeedRequest {
  validators?: FeedValidators;
  /** Stops the download, for example on shutdown. */
  signal?: AbortSignal;
}

export type FetchFeed = (url: string, request?: FeedRequest) => Promise<FeedDownload>;

export interface FeedFetcherOptions {
  /** For the whole download including redirects. */
  timeoutMs?: number;
  /** Counted after decompression. */
  maxBytes?: number;
  maxRedirects?: number;
  /** Internal addresses that may be fetched nevertheless. Only for tests. */
  allowedAddresses?: string[];
  /** Replaces the DNS lookup. Only for tests. */
  lookup?: LookupFunction;
}

/**
 * Creates the only function that may fetch feeds. Users enter the URLs, so the address is checked
 * when the connection is made: a name that resolves to an internal address is refused, on every
 * redirect too, and a name cannot change its address between check and connection.
 */
export function createFeedFetcher({
  timeoutMs = 30_000,
  maxBytes = 20 * 1024 * 1024,
  maxRedirects = 3,
  allowedAddresses = [],
  lookup,
}: FeedFetcherOptions = {}): FetchFeed {
  const agentOptions = { allowIPAddressList: allowedAddresses, ...(lookup && { lookup }) };
  const client = got.extend({
    agent: {
      http: new RequestFilteringHttpAgent(agentOptions),
      https: new RequestFilteringHttpsAgent(agentOptions),
    },
    headers: {
      accept: "text/calendar, */*;q=0.1",
      "user-agent": "calmeleon (+https://github.com/prosumus/calmeleon)",
    },
    maxRedirects,
    retry: { limit: 0 }, // The job queue retries.
    throwHttpErrors: false,
  });

  return async function fetchFeed(url, { validators, signal } = {}) {
    const target = normaliseFeedUrl(url);
    if (target === null) {
      throw new FeedError("invalid-url", "The link is not a valid http, https or webcal address");
    }
    const timeout = AbortSignal.timeout(timeoutMs);
    const stream = client.stream(target, {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: {
        ...(validators?.etag && { "if-none-match": validators.etag }),
        ...(validators?.lastModified && { "if-modified-since": validators.lastModified }),
      },
    });

    try {
      const [response] = (await once(stream, "response")) as [Response];
      if (response.statusCode === 304 && validators) return { status: "unchanged" };
      if (response.statusCode !== 200) {
        throw new FeedError("http-status", `The server answered with ${response.statusCode}`);
      }

      const chunks: Uint8Array[] = [];
      let size = 0;
      for await (const chunk of stream as AsyncIterable<Uint8Array>) {
        size += chunk.length;
        if (size > maxBytes) {
          throw new FeedError("too-large", `The file is larger than ${maxBytes} bytes`);
        }
        chunks.push(chunk);
      }

      const text = decodeFeed(Buffer.concat(chunks), response.headers["content-type"]);
      if (!/^\s*BEGIN:VCALENDAR\s/i.test(text)) {
        throw new FeedError("not-a-calendar", "The answer is not an ICS file");
      }
      return {
        status: "downloaded",
        text,
        etag: response.headers.etag ?? null,
        lastModified: response.headers["last-modified"] ?? null,
      };
    } catch (error) {
      if (signal?.aborted) throw new FeedError("aborted", "The download was stopped");
      if (timeout.aborted) {
        throw new FeedError("timeout", `The download took longer than ${timeoutMs} ms`);
      }
      throw toFeedError(error);
    } finally {
      stream.destroy();
    }
  };
}

function toFeedError(error: unknown): unknown {
  if (error instanceof FeedError || !(error instanceof Error)) return error;
  if (error instanceof MaxRedirectsError) {
    return new FeedError("too-many-redirects", "The link redirects too often");
  }
  // request-filtering-agent has no error code, only this wording.
  if (/^(DNS lookup|Connecting to a Unix domain socket) .*is not allowed\./.test(error.message)) {
    return new FeedError("address-refused", "The link points to an internal address");
  }
  // Every error of got and of Node.js' streams has a code; anything else is a bug.
  if (!("code" in error)) return error;
  return new FeedError("network", `The download failed (${String(error.code)})`);
}
