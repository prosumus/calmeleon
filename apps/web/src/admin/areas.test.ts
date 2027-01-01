import { existsSync } from "node:fs";

import { expect, test } from "vitest";

import messages from "../../messages/de.json";
import { adminAreaPath, adminGroups, isAreaOpen, isInAdminArea } from "./areas.ts";

const areas = adminGroups.flatMap((group) => group.areas);

test("the navigation shows every area once", () => {
  expect(areas.toSorted()).toEqual(Object.keys(messages.admin.areas).toSorted());
});

test.each(areas)("the area %s has a page", (area) => {
  expect(existsSync(new URL(`../../app${adminAreaPath(area)}/page.tsx`, import.meta.url))).toBe(
    true,
  );
});

test.each([
  ["/admin/users", true],
  ["/admin/users/42", true],
  ["/admin/users-export", false],
  ["/admin", false],
])("%s is in the area users: %s", (pathname, expected) => {
  expect(isInAdminArea(pathname, "users")).toBe(expected);
});

test("only places, rules, users and the log are closed to editors", () => {
  expect(areas.filter((area) => !isAreaOpen(area, { isAdmin: false })).toSorted()).toEqual([
    "audit-log",
    "places",
    "rules",
    "users",
  ]);
  expect(areas.every((area) => isAreaOpen(area, { isAdmin: true }))).toBe(true);
});
