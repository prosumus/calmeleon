import { readFile } from "node:fs/promises";
import type { LookupFunction } from "node:net";
import { gzipSync } from "node:zlib";

import { expect, test } from "vitest";

import { createFeedFetcher } from "../../src/feed/fetch-feed.ts";
import { startFeedServer } from "../feed-server.ts";

const calendar = await readFile(
  new URL("../../../../packages/core/test/fixtures/simple.ics", import.meta.url),
  "utf8",
);
const allowedAddresses = ["127.0.0.1"];
const fetchFeed = createFeedFetcher({ allowedAddresses });

test("downloads a file with its validators", async () => {
  await using server = await startFeedServer((_request, response) => {
    response
      .writeHead(200, { etag: '"v1"', "last-modified": "Fri, 01 Jan 2027 08:00:00 GMT" })
      .end(calendar);
  });

  expect(await fetchFeed(`${server.origin}/a.ics`)).toEqual({
    status: "downloaded",
    text: calendar,
    etag: '"v1"',
    lastModified: "Fri, 01 Jan 2027 08:00:00 GMT",
  });
});

test("reads a compressed file and accepts missing validators", async () => {
  await using server = await startFeedServer((_request, response) => {
    response.writeHead(200, { "content-encoding": "gzip" }).end(gzipSync(calendar));
  });

  expect(await fetchFeed(server.origin)).toEqual({
    status: "downloaded",
    text: calendar,
    etag: null,
    lastModified: null,
  });
});

test.each([
  [{ etag: '"v1"', lastModified: null }, { "if-none-match": '"v1"' }],
  [
    { etag: null, lastModified: "Fri, 01 Jan 2027 08:00:00 GMT" },
    { "if-modified-since": "Fri, 01 Jan 2027 08:00:00 GMT" },
  ],
])("asks for changes only: %o", async (validators, expectedHeaders) => {
  let headers = {};
  await using server = await startFeedServer((request, response) => {
    headers = request.headers;
    response.writeHead(304).end();
  });

  expect(await fetchFeed(server.origin, { validators })).toEqual({ status: "unchanged" });
  expect(headers).toMatchObject(expectedHeaders);
});

test("does not accept 'not modified' for a first download", async () => {
  await using server = await startFeedServer((_request, response) => {
    response.writeHead(304).end();
  });

  await expect(fetchFeed(server.origin)).rejects.toMatchObject({ code: "http-status" });
});

test.each([204, 401, 404, 500])("fails on status %i", async (status) => {
  await using server = await startFeedServer((_request, response) => {
    response.writeHead(status).end();
  });

  await expect(fetchFeed(server.origin)).rejects.toMatchObject({
    code: "http-status",
    message: `The server answered with ${status}`,
  });
});

test.each(["before the answer", "within the file"])(
  "stops a server that hangs %s",
  async (when) => {
    await using server = await startFeedServer((_request, response) => {
      if (when === "within the file") response.writeHead(200).write(calendar.slice(0, 40));
    });

    await expect(
      createFeedFetcher({ allowedAddresses, timeoutMs: 200 })(server.origin),
    ).rejects.toMatchObject({ code: "timeout" });
  },
);

test("counts redirects into the time limit", async () => {
  await using server = await startFeedServer((_request, response) => {
    setTimeout(() => response.writeHead(302, { location: "/next" }).end(), 150);
  });

  await expect(
    createFeedFetcher({ allowedAddresses, timeoutMs: 350 })(server.origin),
  ).rejects.toMatchObject({ code: "timeout" });
});

test("can be stopped by the caller", async () => {
  const controller = new AbortController();
  await using server = await startFeedServer(() => controller.abort());

  await expect(fetchFeed(server.origin, { signal: controller.signal })).rejects.toMatchObject({
    code: "aborted",
  });
});

test("stops an oversized file early, also if it is small when compressed", async () => {
  const fetchSmall = createFeedFetcher({ allowedAddresses, maxBytes: 100_000 });
  await using endless = await startFeedServer((_request, response) => {
    const writeMore = () => {
      while (!response.destroyed && response.write("X".repeat(10_000)));
    };
    response.writeHead(200).on("drain", writeMore);
    writeMore();
  });
  await using compressed = await startFeedServer((_request, response) => {
    response.writeHead(200, { "content-encoding": "gzip" }).end(gzipSync("X".repeat(10_000_000)));
  });

  await expect(fetchSmall(endless.origin)).rejects.toMatchObject({ code: "too-large" });
  await expect(fetchSmall(compressed.origin)).rejects.toMatchObject({ code: "too-large" });
});

test("accepts a file of exactly the maximum size", async () => {
  await using server = await startFeedServer((_request, response) => {
    response.end(calendar);
  });
  const maxBytes = Buffer.byteLength(calendar);

  await expect(
    createFeedFetcher({ allowedAddresses, maxBytes })(server.origin),
  ).resolves.toMatchObject({ status: "downloaded" });
  await expect(
    createFeedFetcher({ allowedAddresses, maxBytes: maxBytes - 1 })(server.origin),
  ).rejects.toMatchObject({ code: "too-large" });
});

test("follows three redirects, but not four", async () => {
  await using server = await startFeedServer((request, response) => {
    const left = Number(request.url?.slice(1));
    if (left === 0) response.end(calendar);
    else response.writeHead(302, { location: `/${left - 1}` }).end();
  });

  await expect(fetchFeed(`${server.origin}/3`)).resolves.toMatchObject({ status: "downloaded" });
  await expect(fetchFeed(`${server.origin}/4`)).rejects.toMatchObject({
    code: "too-many-redirects",
  });
});

test("refuses a redirect to an internal address without connecting to it", async () => {
  let connected = false;
  await using internal = await startFeedServer((_request, response) => {
    connected = true;
    response.end(calendar);
  }, "127.0.0.2");
  await using server = await startFeedServer((_request, response) => {
    response.writeHead(302, { location: internal.origin }).end();
  });

  await expect(fetchFeed(server.origin)).rejects.toMatchObject({ code: "address-refused" });
  expect(connected).toBe(false);
});

test.each(["file:///etc/passwd", "ftp://example.org/a.ics", "http://unix:/var/run/some.sock:/"])(
  "does not follow a redirect to %s",
  async (location) => {
    await using server = await startFeedServer((_request, response) => {
      response.writeHead(302, { location }).end();
    });

    await expect(fetchFeed(server.origin)).rejects.toMatchObject({ name: "FeedError" });
  },
);

test("refuses a name that starts to resolve to an internal address", async () => {
  const addresses = ["127.0.0.1", "127.0.0.2"];
  const lookup: LookupFunction = (_hostname, options, callback) => {
    const address = addresses.shift() ?? "";
    if (options.all) callback(null, [{ address, family: 4 }]);
    else callback(null, address, 4);
  };
  await using server = await startFeedServer((_request, response) => {
    response.end(calendar);
  });
  const url = server.origin.replace("127.0.0.1", "feeds.example.org");
  const fetchByName = createFeedFetcher({ allowedAddresses, lookup });

  await expect(fetchByName(url)).resolves.toMatchObject({ status: "downloaded" });
  await expect(fetchByName(url)).rejects.toMatchObject({ code: "address-refused" });
});

test.each([
  ["a web page", "<!DOCTYPE html><title>Login</title>"],
  ["an empty answer", ""],
])("refuses %s instead of a calendar", async (_name, body) => {
  await using server = await startFeedServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/calendar" }).end(body);
  });

  await expect(fetchFeed(server.origin)).rejects.toMatchObject({ code: "not-a-calendar" });
});

test("fails when the connection breaks within the file", async () => {
  await using server = await startFeedServer((_request, response) => {
    response.writeHead(200, { "content-length": calendar.length * 2 });
    response.write(calendar, () => response.destroy());
  });

  await expect(fetchFeed(server.origin)).rejects.toMatchObject({ code: "network" });
});

test("errors contain nothing of the URL", async () => {
  const server = await startFeedServer(() => undefined);
  const url = `${server.origin}/secret.ics?token=secret`;
  await server[Symbol.asyncDispose]();

  const error: unknown = await fetchFeed(url).catch((error: unknown) => error);

  expect(error).toMatchObject({ code: "network" });
  expect(JSON.stringify(error, Object.getOwnPropertyNames(error))).not.toContain("secret");
});
