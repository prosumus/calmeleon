import { useTranslations } from "next-intl";

import { readSyncError } from "./source-status.ts";

/** Explains why a sync or a test failed. */
export function SyncError({ error }: { error: string }) {
  const t = useTranslations("admin.areas.sources.errors");
  const { code, status } = readSyncError(error);
  const key = (t.has(code as "timeout") ? code : "internal-error") as "http-status";
  return <p className="text-danger">{t(key, { status })}</p>;
}
