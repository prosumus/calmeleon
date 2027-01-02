import { describe, expect, test } from "vitest";

import {
  AccessDeniedError,
  type Action,
  authorize,
  createAccess,
  isAllowed,
  type ProtectedObject,
} from "./access.ts";

// root > unit > child, and root > sibling. The editor was given "unit", which includes "child".
const editor = createAccess({ userId: "editor", isAdmin: false, unitIds: ["unit", "child"] });
const admin = createAccess({ userId: "admin", isAdmin: true, unitIds: [] });
const nobody = createAccess({ userId: "nobody", isAdmin: false, unitIds: [] });

const actions: Action[] = ["read", "create", "update", "move", "delete"];

const allowed = (access: typeof editor, object: ProtectedObject) =>
  actions.filter((action) => isAllowed(access, action, object));

const unit = (id: string, parentId: string | null): ProtectedObject => ({
  type: "OrgUnit",
  id,
  parentId,
});
const event = (unitId: string | null): ProtectedObject => ({ type: "Event", unitId });
const source = (
  ownerUnitId: string | null,
  defaultUnitId: string | null = null,
): ProtectedObject => ({
  type: "Source",
  ownerUnitId,
  defaultUnitId,
});
const calendar = (ownerUnitId: string): ProtectedObject => ({
  type: "PublishedCalendar",
  ownerUnitId,
});
const duplicate = (firstUnitId: string | null, secondUnitId: string | null): ProtectedObject => ({
  type: "Duplicate",
  firstUnitId,
  secondUnitId,
});

describe("an editor", () => {
  test.each<[string, ProtectedObject, Action[]]>([
    ["an event of the parent", event("root"), []],
    ["an event of the unit", event("unit"), ["read", "update"]],
    ["an event of a sub-unit", event("child"), ["read", "update"]],
    ["an event of a sibling", event("sibling"), []],
    ["an event without a unit", event(null), []],

    ["a source of the parent", source("root"), []],
    ["a source of the unit", source("unit"), actions],
    ["a source of a sub-unit", source("child", "unit"), actions],
    ["a source of a sibling", source("sibling"), []],
    ["a source that assigns to a sibling", source("unit", "sibling"), []],

    ["a calendar of the parent", calendar("root"), []],
    ["a calendar of the unit", calendar("unit"), actions],
    ["a calendar of a sub-unit", calendar("child"), actions],
    ["a source without a unit", source(null), []],
    ["a source without a unit, with an own default unit", source(null, "unit"), []],
    ["a calendar of a sibling", calendar("sibling"), []],

    ["the parent", unit("root", null), []],
    ["the unit itself", unit("unit", "root"), ["read", "update"]],
    ["a sub-unit", unit("child", "unit"), actions],
    ["a sibling", unit("sibling", "root"), []],

    ["a pair within the unit", duplicate("unit", "child"), ["read", "update"]],
    ["a pair with a sibling", duplicate("unit", "sibling"), []],
    ["the same pair the other way round", duplicate("sibling", "unit"), []],
    ["a pair with an unassigned event", duplicate("unit", null), []],

    ["the rules", { type: "RuleSet" }, []],
    ["the settings of suggestions", { type: "SuggestionSetting" }, []],
    ["a place", { type: "Place" }, ["read"]],
    ["an organiser from a feed", { type: "FeedOrganizer" }, []],
    ["users and rights", { type: "User" }, []],
    ["the list of all changes", { type: "AuditLog" }, []],
    ["an own token", { type: "ApiToken", userId: "editor" }, actions],
    ["the token of somebody else", { type: "ApiToken", userId: "admin" }, []],
  ])("on %s", (_name, object, expected) => {
    expect(allowed(editor, object)).toEqual(expected);
  });
});

const everyObject: [string, ProtectedObject][] = [
  ["an event", event("unit")],
  ["an event without a unit", event(null)],
  ["a source", source("unit", "sibling")],
  ["a source without a unit", source(null)],
  ["a calendar", calendar("unit")],
  ["an organisation", unit("root", null)],
  ["a pair with an unassigned event", duplicate("unit", null)],
  ["the rules", { type: "RuleSet" }],
  ["the settings of suggestions", { type: "SuggestionSetting" }],
  ["a place", { type: "Place" }],
  ["an organiser from a feed", { type: "FeedOrganizer" }],
  ["users and rights", { type: "User" }],
  ["the list of all changes", { type: "AuditLog" }],
];

test.each(everyObject)("an admin may do everything with %s", (_name, object) => {
  expect(allowed(admin, object)).toEqual(actions);
});

test.each(everyObject)("a user without rights may change nothing about %s", (_name, object) => {
  // The names of places are no secret.
  expect(allowed(nobody, object)).toEqual(object.type === "Place" ? ["read"] : []);
});

test("an admin may end the token of somebody else, but not create one in their name", () => {
  expect(allowed(admin, { type: "ApiToken", userId: "admin" })).toEqual(actions);
  expect(allowed(admin, { type: "ApiToken", userId: "editor" })).toEqual(
    actions.filter((action) => action !== "create"),
  );
});

test("everybody changes only the own password, admins too", () => {
  for (const access of [editor, admin, nobody]) {
    expect(allowed(access, { type: "Password", userId: access.userId })).toEqual(["update"]);
    expect(allowed(access, { type: "Password", userId: "somebody else" })).toEqual([]);
  }
});

test("moving something needs the right on both places", () => {
  expect(isAllowed(editor, "update", event("unit"), event("child"))).toBe(true);
  expect(isAllowed(editor, "update", event("unit"), event("sibling"))).toBe(false);
  expect(isAllowed(editor, "update", event("sibling"), event("unit"))).toBe(false);
  expect(isAllowed(editor, "move", unit("child", "unit"), unit("child", "root"))).toBe(false);
});

test("authorize throws when a right is missing", () => {
  expect(() => authorize(editor, "update", event("unit"))).not.toThrow();
  expect(() => authorize(editor, "update", event("unit"), event("sibling"))).toThrow(
    AccessDeniedError,
  );
});
