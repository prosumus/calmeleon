import type { FeedOrganizerData, FeedPlaceData } from "@calmeleon/core";
import { Link } from "@heroui/react";
import { toWebAddress } from "@calmeleon/db";
import { useFormatter, useTranslations } from "next-intl";

import type messages from "../../../messages/de.json";
import { PageHeader } from "../../components/page-header.tsx";
import { PlaceField } from "../../components/place-field.tsx";
import {
  type FeedLinkChoice,
  type FeedLinkKind,
  type FeedRecordDetails,
  type FeedRecordKind,
  recordName,
} from "../../server/feed-records.ts";
import { ActionForm } from "../action-form.tsx";
import { ChangeSection } from "../changes/change-section.tsx";
import { EditForm } from "../edit-form.tsx";
import { Section } from "../section.tsx";
import { linkFeedRecordAction } from "./actions.ts";

type FieldKey = keyof (typeof messages)["admin"]["feedRecords"]["fields"];

interface RecordPageProps extends FeedRecordDetails<FeedPlaceData | FeedOrganizerData> {
  kind: FeedRecordKind;
}

/** Everything that feeds say about a place or an organiser, and what it is linked to. */
export function RecordPage({
  kind,
  id,
  data,
  updatedAt,
  targetId,
  targets,
  suggestion,
  place,
  changes,
}: RecordPageProps) {
  const t = useTranslations("admin.feedRecords");
  const format = useFormatter();
  const { uid, name, shortName, latitude, longitude } = data;
  const accuracy = "accuracy" in data ? data.accuracy : null;
  const position = latitude === null ? null : `${latitude}, ${longitude}`;
  const rows: [FieldKey, string | null][] = [
    ["name", name],
    ["shortName", shortName],
    ["address", "address" in data ? data.address : null],
    ["email", "email" in data ? data.email : null],
    ["phone", "phone" in data ? data.phone : null],
    ["url", "url" in data ? data.url : null],
    ["position", position && accuracy ? `${position} (${accuracy})` : position],
    ["uid", uid],
    ["updatedAt", format.dateTime(updatedAt, "dateTime")],
  ];
  return (
    <>
      <PageHeader title={recordName(data)} description={t(`${kind}.one`)} />
      <div className="grid gap-6">
        <Section title={t("data")}>
          <dl className="grid gap-2 sm:grid-cols-[auto_1fr] sm:gap-x-6">
            {rows.map(
              ([key, value]) =>
                value !== null && (
                  <div key={key} className="contents">
                    <dt className="text-muted">{t(`fields.${key}`)}</dt>
                    <dd className="min-w-0 break-words whitespace-pre-line">
                      {key === "url" && toWebAddress(value) ? (
                        <Link href={value} rel="noreferrer">
                          {value}
                        </Link>
                      ) : (
                        value
                      )}
                    </dd>
                  </div>
                ),
            )}
          </dl>
        </Section>
        <LinkSection kind={kind} id={id} {...{ targetId, targets, suggestion }} />
        {place && <LinkSection kind="organizerPlace" id={id} {...place} />}
        <ChangeSection changes={changes} />
      </div>
    </>
  );
}

interface LinkSectionProps extends FeedLinkChoice {
  kind: FeedLinkKind;
  /** ID of the record. */
  id: string;
}

/** The choice what a record is linked to. */
function LinkSection({ kind, id, targetId, targets, suggestion }: LinkSectionProps) {
  const t = useTranslations("admin.feedRecords");
  const isSuggested = targetId === null && suggestion !== null;
  return (
    <Section title={t(`${kind}.link`)}>
      <p>{t(`${kind}.linkDescription`)}</p>
      <EditForm
        // After a change the field has to start anew.
        key={targetId}
        action={linkFeedRecordAction}
        values={{ kind, id }}
        submit={t("submit")}
      >
        <PlaceField
          label={isSuggested ? t(`${kind}.suggestion`) : t(`${kind}.target`)}
          name="targetId"
          isRequired
          places={targets}
          defaultValue={targetId ?? suggestion ?? ""}
        />
      </EditForm>
      {targetId !== null && (
        <ActionForm
          action={linkFeedRecordAction}
          values={{ kind, id, targetId: "" }}
          submit={t("unlink")}
        />
      )}
    </Section>
  );
}
