import { expect, test } from "vitest";

import { clientAddress } from "./client-address.ts";

test.each([
  ["192.0.2.1", "192.0.2.1"],
  ["203.0.113.9, 192.0.2.1", "192.0.2.1"],
  ["::ffff:192.0.2.1", "192.0.2.1"],
  ["192.0.2.1:4711", "unknown"],
  ["", "unknown"],
])("of %o is %o", (header, expected) => {
  expect(clientAddress(new Headers({ "x-forwarded-for": header }))).toBe(expected);
});

test("is the same within an IPv6 network, and different in another", () => {
  const of = (address: string) => clientAddress(new Headers({ "x-forwarded-for": address }));

  expect(of("2001:db8:1:2::1")).toBe(of("2001:db8:1:2:ffff::9"));
  expect(of("2001:db8:1:2::1")).not.toBe(of("2001:db8:1:3::1"));
});
