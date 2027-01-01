import { expect, test } from "vitest";

import { readBackupStoreSettings } from "./backup-store.ts";

test("only the bucket is required", () => {
  expect(readBackupStoreSettings({ S3_BUCKET: "backups", S3_ENDPOINT: "", S3_REGION: "" })).toEqual(
    { bucket: "backups", prefix: "", region: "us-east-1", pathStyle: true },
  );
  expect(() => readBackupStoreSettings({})).toThrow("S3_BUCKET is missing");
});

test("reads all settings", () => {
  expect(
    readBackupStoreSettings({
      S3_BUCKET: "backups",
      S3_ENDPOINT: "https://s3.example.org",
      S3_REGION: "eu-central-1",
      S3_PREFIX: "calmeleon/",
      S3_PATH_STYLE: "false",
    }),
  ).toEqual({
    bucket: "backups",
    endpoint: "https://s3.example.org",
    region: "eu-central-1",
    prefix: "calmeleon/",
    pathStyle: false,
  });
});
