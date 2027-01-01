import { expect, test } from "vitest";

import { displayName } from "./auth.ts";

test.each([
  [{ name: "Ada Lovelace", preferred_username: "ada", email: "ada@example.org" }, "Ada Lovelace"],
  [{ name: "", preferred_username: "ada", email: "ada@example.org" }, "ada"],
  [{ email: "ada@example.org" }, "ada@example.org"],
  [{}, ""],
])("the display name of %o is %o", (profile, expected) => {
  expect(displayName(profile)).toBe(expected);
});
