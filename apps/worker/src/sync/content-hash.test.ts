import { parseFeed, type SourceEvent } from "@calmeleon/core";
import { expect, test } from "vitest";

import { contentHash } from "./content-hash.ts";

function read(...lines: string[]): SourceEvent {
  const text = ["BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:1", "DTSTART:20270220T180000Z"]
    .concat(lines, "END:VEVENT", "END:VCALENDAR", "")
    .join("\r\n");
  return parseFeed(text).events[0]!;
}

test("ignores the time at which the server wrote the file", () => {
  expect(contentHash(read("DTSTAMP:20270101T000000Z"))).toBe(
    contentHash(read("DTSTAMP:20270102T000000Z")),
  );
});

test("changes with the content, also deep inside", () => {
  const hashes = [
    read("SUMMARY:A"),
    read("SUMMARY:B"),
    read("SUMMARY:A", "DURATION:PT1H"),
    read("SUMMARY:A", "CATEGORIES:x"),
    read("SUMMARY:A", "CATEGORIES:x,y"),
  ].map(contentHash);

  expect(new Set(hashes).size).toBe(hashes.length);
});

test("does not depend on the order of the fields", () => {
  const event = read("SUMMARY:A");
  const reversed = Object.fromEntries(Object.entries(event).reverse()) as unknown as SourceEvent;

  expect(contentHash(reversed)).toBe(contentHash(event));
});
