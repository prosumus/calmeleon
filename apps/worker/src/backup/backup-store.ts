import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import {
  DeleteObjectCommand,
  GetObjectCommand,
  paginateListObjectsV2,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

export interface BackupStoreSettings {
  bucket: string;
  /** Start of every key, such as `calmeleon/`. */
  prefix: string;
  region: string;
  /** Address of the storage. Without it, Amazon S3. */
  endpoint?: string;
  /** Put the bucket into the path of the address instead of the host name. */
  pathStyle: boolean;
}

export interface BackupStore {
  /** Stores a file as the backup of this moment and returns its name. */
  upload(file: string, now: Temporal.Instant): Promise<string>;
  /** Names of all backups, the newest first. */
  list(): Promise<string[]>;
  /** Saves a backup, by default the newest, to a file and returns its name. */
  download(file: string, name?: string): Promise<string>;
  /** Deletes all but the newest backups and returns the names of the deleted ones. */
  prune(copies: number): Promise<string[]>;
}

/** Only files with such a name are ever listed or deleted. Sorted by name, they are in order of time. */
const BACKUP_NAME = /^calmeleon-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z\.dump$/;

const backupName = (now: Temporal.Instant) =>
  `calmeleon-${now.toString({ smallestUnit: "second" }).replaceAll(":", "-")}.dump`;

export function readBackupStoreSettings(
  env: Record<string, string | undefined>,
): BackupStoreSettings {
  const bucket = env["S3_BUCKET"];
  if (!bucket) throw new Error("S3_BUCKET is missing");
  const endpoint = env["S3_ENDPOINT"];
  return {
    bucket,
    prefix: env["S3_PREFIX"] ?? "",
    region: env["S3_REGION"] || "us-east-1",
    pathStyle: env["S3_PATH_STYLE"] !== "false",
    ...(endpoint && { endpoint }),
  };
}

/** Keeps database dumps in S3. The keys come from `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`. */
export function createBackupStore({
  bucket,
  prefix,
  region,
  endpoint,
  pathStyle,
}: BackupStoreSettings): BackupStore {
  const client = new S3Client({
    region,
    forcePathStyle: pathStyle,
    // A network plugin can need some seconds until it lets a new pod through.
    maxAttempts: 8,
    // Many storages that are not from Amazon do not know the newer checksums.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    ...(endpoint && { endpoint }),
  });

  async function list(): Promise<string[]> {
    const names: string[] = [];
    for await (const page of paginateListObjectsV2({ client }, { Bucket: bucket, Prefix: prefix }))
      for (const { Key = "" } of page.Contents ?? []) names.push(Key.slice(prefix.length));
    return names
      .filter((name) => BACKUP_NAME.test(name))
      .sort()
      .reverse();
  }

  return {
    list,
    async upload(file, now) {
      const name = backupName(now);
      const hash = createHash("md5");
      await pipeline(createReadStream(file), hash);
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: prefix + name,
          Body: createReadStream(file),
          ContentLength: (await stat(file)).size,
          // The storage refuses a file that arrives damaged.
          ContentMD5: hash.digest("base64"),
        }),
      );
      return name;
    },
    async download(file, name) {
      const chosen = name ?? (await list())[0];
      if (!chosen) throw new Error("There is no backup");
      const { Body } = await client.send(
        new GetObjectCommand({ Bucket: bucket, Key: prefix + chosen }),
      );
      await pipeline(Body as Readable, createWriteStream(file));
      return chosen;
    },
    async prune(copies) {
      // A mistake in the settings must not delete everything.
      if (!Number.isInteger(copies) || copies < 1) throw new Error("Keep at least one backup");
      const old = (await list()).slice(copies);
      for (const name of old)
        await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: prefix + name }));
      return old;
    },
  };
}
