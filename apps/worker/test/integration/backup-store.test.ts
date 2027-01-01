import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { GenericContainer, type StartedTestContainer, Wait } from "testcontainers";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

import { createBackupStore } from "../../src/backup/backup-store.ts";

const S3_IMAGE = "versity/versitygw:v1.12.0";

let container: StartedTestContainer;
let directory: string;
let endpoint: string;

beforeAll(async () => {
  vi.stubEnv("AWS_ACCESS_KEY_ID", "test-access");
  vi.stubEnv("AWS_SECRET_ACCESS_KEY", "test-secret");
  directory = await mkdtemp(join(tmpdir(), "calmeleon-backup-"));
  container = await new GenericContainer(S3_IMAGE)
    .withEnvironment({ ROOT_ACCESS_KEY: "test-access", ROOT_SECRET_KEY: "test-secret" })
    .withEntrypoint(["sh", "-c"])
    .withCommand(["mkdir -p /data/backups && exec versitygw posix /data"])
    .withExposedPorts(7070)
    .withWaitStrategy(Wait.forListeningPorts())
    .start();
  endpoint = `http://${container.getHost()}:${container.getMappedPort(7070)}`;
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await container?.stop();
  await rm(directory, { recursive: true });
});

const open = (prefix: string, bucket = "backups") =>
  createBackupStore({ bucket, prefix, endpoint, region: "us-east-1", pathStyle: true });

async function dump(content: string): Promise<string> {
  const file = join(directory, "dump");
  await writeFile(file, content);
  return file;
}
const day = (number: number) => Temporal.Instant.from(`2026-03-0${number}T02:15:00.5Z`);
const nameOf = (number: number) => `calmeleon-2026-03-0${number}T02-15-00Z.dump`;

test("returns the newest backup, or the one asked for", async () => {
  const store = open("download/");
  const target = join(directory, "restored");
  await expect(store.download(target)).rejects.toThrow("There is no backup");

  await store.upload(await dump("second"), day(2));
  await store.upload(await dump("first"), day(1));

  expect(await store.list()).toEqual([nameOf(2), nameOf(1)]);
  expect(await store.download(target)).toBe(nameOf(2));
  expect(await readFile(target, "utf8")).toBe("second");
  expect(await store.download(target, nameOf(1))).toBe(nameOf(1));
  expect(await readFile(target, "utf8")).toBe("first");
});

test("deletes only the oldest backups and no other files", async () => {
  const store = open("prune/");
  const other = open("prune/other/");
  await other.upload(await dump("other"), day(1));
  await new S3Client({ endpoint, region: "us-east-1", forcePathStyle: true }).send(
    new PutObjectCommand({ Bucket: "backups", Key: "prune/a-notes.txt", Body: "mine" }),
  );
  for (const number of [1, 2, 3, 4]) await store.upload(await dump("content"), day(number));

  expect(await store.prune(2)).toEqual([nameOf(2), nameOf(1)]);
  expect(await store.prune(2)).toEqual([]);

  expect(await store.list()).toEqual([nameOf(4), nameOf(3)]);
  expect(await other.list()).toEqual([nameOf(1)]);
  await expect(store.download(join(directory, "notes"), "a-notes.txt")).resolves.toBeDefined();
  await expect(store.prune(0)).rejects.toThrow("Keep at least one backup");
  await expect(store.prune(Number.NaN)).rejects.toThrow("Keep at least one backup");
});

test("fails when the bucket does not exist", async () => {
  await expect(open("", "missing").upload(await dump("content"), day(1))).rejects.toThrow();
});
