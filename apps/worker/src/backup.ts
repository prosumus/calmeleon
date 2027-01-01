// Run by the Helm chart, from the same image as the worker:
//   node dist/backup.js upload <file>     Stores a dump in S3 and deletes the oldest ones
//   node dist/backup.js download <file>   Fetches the dump named in BACKUP_NAME, or the newest
import { pino } from "pino";

import { createBackupStore, readBackupStoreSettings } from "./backup/backup-store.ts";

const logger = pino({ name: "backup" });
const [action, file] = process.argv.slice(2);
if ((action !== "upload" && action !== "download") || !file)
  throw new Error("Usage: backup.js upload|download <file>");

try {
  const store = createBackupStore(readBackupStoreSettings(process.env));
  if (action === "upload") {
    logger.info({ backup: await store.upload(file, Temporal.Now.instant()) }, "backup stored");
    const deleted = await store.prune(Number(process.env["BACKUP_COPIES"] ?? 14));
    logger.info({ deleted }, "old backups deleted");
  } else {
    const backup = await store.download(file, process.env["BACKUP_NAME"] || undefined);
    logger.info({ backup }, "backup downloaded");
  }
} catch (error) {
  // Errors of the storage also carry the ID of the key and the signed request.
  const { name, message } = error as Error;
  logger.fatal({ error: `${name}: ${message}` }, `${action} failed`);
  process.exitCode = 1;
}
