import { expect, test } from "vitest";

import { loginErrorKey } from "./login-error.ts";

test.each([
  [undefined, undefined],
  ["unavailable", "unavailable"],
  ["email_not_found", "email"],
  ["account_not_linked", "account"],
  ["state_mismatch", "failed"],
  ["constructor", "failed"],
  [["unavailable", "x"], "failed"],
])("the error %o is shown as %o", (error, key) => {
  expect(loginErrorKey(error)).toBe(key);
});
