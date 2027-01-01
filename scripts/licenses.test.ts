import { expect, test } from "vitest";

import { findRefused } from "./licenses.ts";

const pkg = (name: string) => [{ name, versions: ["1.0.0"] }];

test.each(["MIT", "MPL-2.0", "(MIT OR GPL-3.0-only)", "Apache-2.0 AND ISC"])(
  "accepts %s",
  (license) => {
    expect(findRefused({ [license]: pkg("a") })).toEqual([]);
  },
);

test.each(["GPL-3.0-only", "AGPL-3.0-or-later", "MIT AND GPL-2.0-only", "Unknown", "SEE LICENSE"])(
  "refuses %s",
  (license) => {
    expect(findRefused({ [license]: pkg("a") })).toEqual([`a@1.0.0 (${license})`]);
  },
);

test("an exception covers one package with one licence only", () => {
  const report = {
    "LGPL-3.0-or-later": [...pkg("@img/sharp-libvips-linux-x64"), ...pkg("other")],
    "GPL-3.0-only": pkg("caniuse-lite"),
    "Public Domain": [...pkg("jsonify"), ...pkg("other")],
  };

  expect(findRefused(report)).toEqual([
    "other@1.0.0 (LGPL-3.0-or-later)",
    "caniuse-lite@1.0.0 (GPL-3.0-only)",
    "other@1.0.0 (Public Domain)",
  ]);
});
