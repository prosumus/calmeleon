import { expect, test } from "vitest";

import { decodeFeed } from "./decode-feed.ts";

const text = "SUMMARY:Bücher – 5 €";

test.each([undefined, "text/calendar", "text/calendar; charset=utf-8"])(
  "reads UTF-8 announced as %s",
  (contentType) => {
    expect(decodeFeed(Buffer.from(text), contentType)).toBe(text);
  },
);

test("removes a byte order mark", () => {
  expect(decodeFeed(Buffer.from(`\uFEFF${text}`))).toBe(text);
});

test("trusts valid UTF-8 more than the announced encoding", () => {
  expect(decodeFeed(Buffer.from(text), "text/calendar; charset=iso-8859-1")).toBe(text);
});

test.each(["utf-16le", "utf-16be"])("recognises %s by its byte order mark", (encoding) => {
  const bytes = Buffer.from(`\uFEFF${text}`, "utf16le");
  if (encoding === "utf-16be") bytes.swap16();

  expect(decodeFeed(bytes)).toBe(text);
});

test("uses the announced encoding for other bytes", () => {
  // "Łódź" in ISO 8859-2
  const bytes = Uint8Array.of(0xa3, 0xf3, 0x64, 0xbc);

  expect(decodeFeed(bytes, 'text/calendar; charset="ISO-8859-2"')).toBe("Łódź");
});

test.each([undefined, "text/calendar; charset=utf-8", "text/calendar; charset=unknown"])(
  "falls back to Windows-1252 when the announcement is %s",
  (contentType) => {
    // "Bücher €" in Windows-1252
    const bytes = Uint8Array.of(0x42, 0xfc, 0x63, 0x68, 0x65, 0x72, 0x20, 0x80);

    expect(decodeFeed(bytes, contentType)).toBe("Bücher €");
  },
);

test("reads UTF-8 whose lines are folded within a letter", () => {
  const bytes = Buffer.from("SUMMARY:B\u00fccher\r\nLOCATION:Saal");
  const withinLetter = bytes.indexOf(0xbc);
  const folded = Buffer.concat([
    bytes.subarray(0, withinLetter),
    Buffer.from("\r\n "),
    bytes.subarray(withinLetter),
  ]);

  expect(decodeFeed(folded, "text/calendar; charset=utf-8")).toBe(
    "SUMMARY:B\u00fccher\r\nLOCATION:Saal",
  );
});

test("leaves out NUL characters", () => {
  expect(decodeFeed(Buffer.from("SUMMARY:A\0B"))).toBe("SUMMARY:AB");
});
