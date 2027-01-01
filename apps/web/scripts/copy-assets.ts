// The standalone server serves static files, but `next build` leaves copying them to us:
// https://nextjs.org/docs/app/api-reference/config/next-config-js/output
import { cpSync, existsSync } from "node:fs";
import { join } from "node:path";

const web = join(import.meta.dirname, "..");
const standalone = join(web, ".next/standalone/apps/web");

for (const directory of [".next/static", "public"]) {
  const source = join(web, directory);
  if (existsSync(source)) cpSync(source, join(standalone, directory), { recursive: true });
}
