import { expect, test } from "vitest";

import { loginPath, pathAfterLogin } from "./login-path.ts";

test.each(["/admin", "/admin/users", "/admin/users/0b6f-42"])("the login returns to %s", (path) => {
  expect(pathAfterLogin(path)).toBe(path);
});

test.each([
  undefined,
  null,
  ["/admin"],
  "",
  "/",
  "//example.org",
  "https://example.org/admin",
  "/admin/..//example.org",
  "/admin\\example.org",
  "/administrator",
  "/admin/users\n",
])("the login does not go to %o", (requested) => {
  expect(pathAfterLogin(requested)).toBe("/admin");
});

test("the address of the login names the page only if it is not the usual one", () => {
  expect(loginPath("/admin")).toBe("/login");
  expect(loginPath("/admin/users")).toBe("/login?next=%2Fadmin%2Fusers");
});
