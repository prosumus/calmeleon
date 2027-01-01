import type { LookupFunction } from "node:net";

import { expect, test } from "vitest";

import { createFeedFetcher } from "./fetch-feed.ts";

/** Answers every name with one address, without asking a DNS server. */
const resolveTo =
  (address: string, family: 4 | 6): LookupFunction =>
  (_hostname, options, callback) => {
    if (options.all) callback(null, [{ address, family }]);
    else callback(null, address, family);
  };

// No connection is made in any of these cases.
test.each([
  ["loopback", "127.0.0.1", 4],
  ["another loopback address", "127.8.8.8", 4],
  ["private network 10", "10.0.0.1", 4],
  ["private network 172.16", "172.16.0.1", 4],
  ["private network 192.168", "192.168.1.1", 4],
  ["shared address space", "100.64.0.1", 4],
  ["link-local, used for cloud metadata", "169.254.169.254", 4],
  ["unspecified", "0.0.0.0", 4],
  ["multicast", "224.0.0.1", 4],
  ["broadcast", "255.255.255.255", 4],
  ["IPv6 loopback", "::1", 6],
  ["IPv6 unspecified", "::", 6],
  ["IPv6 unique local", "fd00::1", 6],
  ["IPv6 link-local", "fe80::1", 6],
  ["IPv6 multicast", "ff02::1", 6],
  ["IPv4 mapped to IPv6", "::ffff:10.0.0.1", 6],
  ["NAT64 of a private address", "64:ff9b::10.0.0.1", 6],
] as const)("refuses an internal address: %s", async (_name, address, family) => {
  const refused = { name: "FeedError", code: "address-refused" };
  const literal = family === 6 ? `[${address}]` : address;

  await expect(createFeedFetcher()(`http://${literal}/a.ics`)).rejects.toMatchObject(refused);
  await expect(createFeedFetcher()(`https://${literal}/a.ics`)).rejects.toMatchObject(refused);
  await expect(
    createFeedFetcher({ lookup: resolveTo(address, family) })("https://example.org/a.ics"),
  ).rejects.toMatchObject(refused);
});

test.each(["http://2130706433/", "http://0x7f.1/", "http://0177.0.0.1/", "http://127.1/"])(
  "refuses another spelling of an internal address: %s",
  async (url) => {
    await expect(createFeedFetcher()(url)).rejects.toMatchObject({ code: "address-refused" });
  },
);

test("refuses an invalid URL", async () => {
  await expect(createFeedFetcher()("file:///etc/passwd")).rejects.toMatchObject({
    code: "invalid-url",
  });
});
