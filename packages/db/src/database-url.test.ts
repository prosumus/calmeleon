import { expect, test } from "vitest";

import { readDatabaseUrl } from "./database-url.ts";

test.each(["postgresql://user:secret@db/app", "postgres://user:secret@db/app"])(
  "accepts %s",
  (url) => {
    expect(readDatabaseUrl({ DATABASE_URL: url })).toBe(url);
  },
);

test.each([{}, { DATABASE_URL: "" }])("rejects a missing value: %o", (env) => {
  expect(() => readDatabaseUrl(env)).toThrow("DATABASE_URL is not set");
});

test("rejects another protocol without repeating the value", () => {
  expect(() => readDatabaseUrl({ DATABASE_URL: "mysql://user:secret@db/app" })).toThrow(
    /^DATABASE_URL must start with postgresql:\/\/$/,
  );
});
