import type { FeedOrganizerData, FeedPlaceData } from "@calmeleon/core";
import { Link } from "@heroui/react";
import { useTranslations } from "next-intl";

import { PageHeader } from "../../components/page-header.tsx";
import { type FeedRecord, type FeedRecordKind, recordName } from "../../server/feed-records.ts";
import { Section } from "../section.tsx";
import { feedRecordsPath } from "./record-options.ts";

interface RecordListProps {
  kind: FeedRecordKind;
  records: readonly FeedRecord<FeedPlaceData | FeedOrganizerData>[];
  /** Names of the managed places or the units, by their IDs. */
  labels: ReadonlyMap<string, string>;
}

/** What feeds name by a UID, first what nobody has linked yet. */
export function RecordList({ kind, records, labels }: RecordListProps) {
  const t = useTranslations("admin.feedRecords");
  const isLinked = ({ targetId }: FeedRecord<unknown>) => targetId !== null;
  const parts = [
    { title: t("open"), hint: t("openHint"), shown: records.filter((record) => !isLinked(record)) },
    { title: t("linked"), hint: null, shown: records.filter(isLinked) },
  ].filter(({ shown }) => shown.length > 0);
  return (
    <>
      <PageHeader title={t(`${kind}.title`)} description={t(`${kind}.description`)} />
      <div className="grid gap-6">
        {parts.length === 0 && <p>{t("empty")}</p>}
        {parts.map(({ title, hint, shown }) => (
          <Section key={title} title={title}>
            {hint !== null && <p>{hint}</p>}
            <ul className="grid gap-3">
              {shown.map(({ id, data, targetId }) => (
                <li key={id} className="min-w-0 break-words">
                  <Link href={`${feedRecordsPath(kind)}/${id}`} className="min-h-8 break-words">
                    {recordName(data)}
                  </Link>
                  <span className="block text-muted">
                    {targetId === null
                      ? (data.address ?? data.shortName)
                      : t("linkedTo", { target: labels.get(targetId) ?? "" })}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        ))}
      </div>
    </>
  );
}
