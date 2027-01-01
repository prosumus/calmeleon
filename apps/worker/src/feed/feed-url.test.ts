import { expect, test } from "vitest";

import { maskFeedUrl, normaliseFeedUrl } from "./feed-url.ts";

test.each([
  ["webcal://example.org/a.ics", "https://example.org/a.ics"],
  ["webcals://example.org/a.ics", "https://example.org/a.ics"],
  ["WEBCAL://Example.org/A.ics", "https://example.org/A.ics"],
  ["webcal://example.org:8443/a.ics", "https://example.org:8443/a.ics"],
  ["  http://example.org/a.ics\n", "http://example.org/a.ics"],
  ["https://example.org", "https://example.org/"],
  ["https://example.org/a.ics?token=x#top", "https://example.org/a.ics?token=x"],
  ["https://bücher.example/a.ics", "https://xn--bcher-kva.example/a.ics"],
])("normalises %j", (input, expected) => {
  expect(normaliseFeedUrl(input)).toBe(expected);
});

test.each(["", "example.org/a.ics", "ftp://example.org/a.ics", "file:///etc/passwd", "https://"])(
  "refuses %j",
  (input) => {
    expect(() => normaliseFeedUrl(input)).toThrow(
      expect.objectContaining({ name: "FeedError", code: "invalid-url" }),
    );
  },
);

test.each([
  ["https://user:secret@example.org/private/secret/a.ics?token=secret", "https://example.org/…"],
  ["webcal://example.org:8443/secret.ics", "https://example.org:8443/…"],
  ["not a URL with a secret", "(invalid URL)"],
])("masks %j", (input, expected) => {
  expect(maskFeedUrl(input)).toBe(expected);
});
