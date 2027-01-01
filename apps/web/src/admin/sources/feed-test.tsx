import type { FeedTestResult } from "@calmeleon/db";
import { useTranslations } from "next-intl";

import { EventList } from "./event-list.tsx";
import { SyncError } from "./sync-error.tsx";

interface FeedTestProps {
  isPending: boolean;
  /** Why the test could not be made. */
  error?: string;
  result?: FeedTestResult;
}

/** What a test of a link found. */
export function FeedTest({ isPending, error, result }: FeedTestProps) {
  const t = useTranslations("admin.areas.sources.test");
  return (
    <div role="status" className="grid gap-2">
      {isPending ? (
        <p>{t("running")}</p>
      ) : error !== undefined ? (
        <p className="text-danger">{error}</p>
      ) : result?.ok ? (
        <>
          <p>{t("ok", { events: result.events })}</p>
          {result.name !== null && <p>{t("name", { name: result.name })}</p>}
          {result.skipped > 0 && <p>{t("skipped", { skipped: result.skipped })}</p>}
          <EventList
            events={result.samples.map((event, index) => ({ key: String(index), ...event }))}
          />
        </>
      ) : (
        result && (
          <>
            <p>{t("failed")}</p>
            <SyncError error={result.error} />
          </>
        )
      )}
    </div>
  );
}
