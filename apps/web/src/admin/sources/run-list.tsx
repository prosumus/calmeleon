import type { SyncRun } from "@calmeleon/db";
import { useFormatter, useTranslations } from "next-intl";

import { SyncError } from "./sync-error.tsx";

/** What happened at each sync, newest first. */
export function RunList({ runs }: { runs: readonly SyncRun[] }) {
  const t = useTranslations("admin.areas.sources.runs");
  const format = useFormatter();
  if (runs.length === 0) return <p>{t("empty")}</p>;
  return (
    <ul className="grid gap-3">
      {runs.map(({ id, startedAt, outcome, error, received, added, changed, removed, skipped }) => (
        <li key={id}>
          <p className="flex flex-wrap gap-x-3">
            <span>{format.dateTime(startedAt, "dateTime")}</span>
            <span className="font-semibold">{t(`outcome.${outcome}`)}</span>
          </p>
          {(outcome === "succeeded" || outcome === "held") && (
            <p className="flex flex-wrap gap-x-3 text-muted">
              <span>
                {outcome === "held"
                  ? t("heldCounts", { received, removed })
                  : t("counts", { received, added, changed, removed })}
              </span>
              {skipped > 0 && <span>{t("skipped", { skipped })}</span>}
            </p>
          )}
          {error !== null && <SyncError error={error} />}
        </li>
      ))}
    </ul>
  );
}
