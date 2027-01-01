import { expect, test } from "vitest";

import { runRow, sourceRow } from "../../../test/support/rows.ts";
import { readSyncError, sourceStatus } from "./source-status.ts";

test.each([
  ["new", true, null],
  ["running", true, "running"],
  ["ok", true, "succeeded"],
  ["ok", true, "unchanged"],
  ["held", true, "held"],
  ["failed", true, "failed"],
  ["paused", false, null],
  ["paused", false, "held"],
  ["running", false, "running"],
] as const)("is %s if enabled is %s and the last run %s", (expected, enabled, outcome) => {
  expect(sourceStatus(sourceRow({ enabled }), outcome && runRow({ outcome }))).toBe(expected);
});

test.each([
  ["http-status: The server answered with 404", { code: "http-status", status: "404" }],
  ["timeout: The download took longer than 30000 ms", { code: "timeout", status: "" }],
  ["truncated: The ICS file cannot be used: truncated", { code: "truncated", status: "" }],
  ["something", { code: "something", status: "" }],
])("reads the error %j", (error, expected) => {
  expect(readSyncError(error)).toEqual(expected);
});
