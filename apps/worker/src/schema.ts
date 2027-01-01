// Run by the Helm chart, from the same image as the worker:
//   node dist/schema.js migrate <directory>   Applies the migrations
//   node dist/schema.js wait <directory>      Waits until they have been applied
import { migrateDatabase, readDatabaseUrl, waitForSchema } from "@calmeleon/db";
import { pino } from "pino";

const logger = pino({ name: "schema" });
const actions = new Map([
  ["migrate", migrateDatabase],
  ["wait", waitForSchema],
]);

const [name = "", directory] = process.argv.slice(2);
const action = actions.get(name);
if (!action || !directory) throw new Error("Usage: schema.js migrate|wait <directory>");

try {
  await action({ url: readDatabaseUrl(process.env), directory, log: logger });
} catch (error) {
  logger.fatal({ err: error }, `${name} failed`);
  process.exitCode = 1;
}
