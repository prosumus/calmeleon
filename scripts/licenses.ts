import satisfies from "spdx-satisfies";

/** The part of `pnpm licenses list --json` that is needed: packages grouped by licence. */
export type LicenseReport = Record<string, { name: string; versions: string[] }[]>;

/** Licences that allow use in an MIT project, see CONTRIBUTING.md. */
const allowed = [
  "0BSD",
  "Apache-2.0",
  "BlueOak-1.0.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "CC0-1.0",
  "ISC",
  "MIT",
  "MIT-0",
  "MPL-2.0",
];

/** Packages accepted with another licence. Each needs an entry in docs/decisions.md. */
const exceptions = [
  // Browser data, used while building. The licence asks for attribution only.
  { name: /^caniuse-lite$/, license: "CC-BY-4.0" },
  // Licence lists, used by this check only. Attribution as well.
  { name: /^spdx-(exceptions|ranges)$/, license: "CC-BY-3.0" },
  // Used by the check of the message file only. In the public domain, which has no SPDX name.
  { name: /^jsonify$/, license: "Public Domain" },
  // Image library that Next.js loads through sharp. Separate, unchanged shared library.
  { name: /^@img\/sharp-libvips-/, license: "LGPL-3.0-or-later" },
  // Public domain. Used by the Prisma CLI and by Testcontainers.
  { name: /^(postgres|tweetnacl)$/, license: "Unlicense" },
];

function isAllowed(license: string, name: string): boolean {
  const accepted = exceptions.filter((e) => e.name.test(name)).map((e) => e.license);
  if (accepted.includes(license)) return true;
  try {
    return satisfies(license, [...allowed, ...accepted]);
  } catch {
    return false; // Not an SPDX expression, for example "Unknown" or "SEE LICENSE IN …".
  }
}

/** Lists every package whose licence does not fit, as `name@version (licence)`. */
export function findRefused(report: LicenseReport): string[] {
  return Object.entries(report).flatMap(([license, packages]) =>
    packages
      .filter(({ name }) => !isAllowed(license, name))
      .map(({ name, versions }) => `${name}@${versions.join(", ")} (${license})`),
  );
}
