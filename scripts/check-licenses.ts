import { execFileSync } from "node:child_process";

import { findRefused, type LicenseReport } from "./licenses.ts";

const output = execFileSync("pnpm", ["licenses", "list", "--recursive", "--json"], {
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
});
const report = JSON.parse(output) as LicenseReport;
const total = Object.values(report).flat().length;
const refused = findRefused(report);

if (total === 0) {
  console.error("pnpm reported no packages. Run pnpm install first.");
  process.exitCode = 1;
} else if (refused.length > 0) {
  console.error(`These licences do not fit an MIT project:\n${refused.join("\n")}`);
  process.exitCode = 1;
} else {
  console.log(`The licences of ${total} packages fit.`);
}
