import { CORRECTION_LIMITS } from "@calmeleon/core";
import { toTime } from "@calmeleon/db";
import { Link } from "@heroui/react";
import { useTranslations } from "next-intl";

import { EventTime } from "../../components/event-time.tsx";
import { PageHeader } from "../../components/page-header.tsx";
import type { EventDetails } from "../../server/events.ts";
import { ActionForm } from "../action-form.tsx";
import { adminAreaPath } from "../areas.ts";
import { ChangeSection } from "../changes/change-section.tsx";
import { Section } from "../section.tsx";
import { treeLabels, unitLabels } from "../unit-labels.ts";
import { hideEventAction } from "./actions.ts";
import { CorrectedFields } from "./corrected-fields.tsx";
import { EventChips } from "./event-chips.tsx";
import { EventForm } from "./event-form.tsx";
import { toFormValues } from "./event-input.ts";

/** One published event, with its corrections and the form to change it. */
export function EventPage({
  event,
  values,
  corrected,
  sources,
  series,
  occurrences,
  units,
  places,
  moveTo,
  changes,
}: EventDetails) {
  const t = useTranslations("admin.areas.events");
  const labels = unitLabels(units);
  const placeLabels = treeLabels(places);
  const hidden = corrected.find(({ field }) => field === "visibility");
  const pathOf = (id: string) => `${adminAreaPath("events")}/${id}`;
  return (
    <>
      <PageHeader
        title={event.title || t("noTitle")}
        description={<EventTime time={values.time} />}
      />
      <div className="grid gap-6">
        <div className="grid gap-2">
          <p className="flex flex-wrap gap-2 empty:hidden">
            <EventChips event={event} />
          </p>
          <p className="break-words">{t("page.sources", { sources: sources.join(", ") })}</p>
          {series && (
            <p>
              {t("page.ofSeries")}{" "}
              <Link href={pathOf(series.id)}>{series.title || t("noTitle")}</Link>
            </p>
          )}
        </div>
        <Section title={t("corrections.title")}>
          <p className="text-muted">{t("corrections.description")}</p>
          <CorrectedFields
            eventId={event.id}
            corrected={corrected}
            units={labels}
            places={placeLabels}
          />
        </Section>
        <Section title={t("form.title")}>
          {event.recurrence !== null && <p className="text-muted">{t("form.series")}</p>}
          <EventForm
            eventId={event.id}
            values={toFormValues(values)}
            hasTime={event.recurrence === null}
            units={[...labels].filter(([id]) => moveTo.includes(id))}
            allowNoUnit={moveTo.includes(null)}
            places={[...placeLabels]}
            limits={CORRECTION_LIMITS}
          />
        </Section>
        {occurrences.length > 0 && (
          <Section title={t("page.occurrences")}>
            <ul className="grid gap-2">
              {occurrences.map((occurrence) => (
                <li key={occurrence.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Link href={pathOf(occurrence.id)} className="min-w-0 break-words">
                    {occurrence.title || t("noTitle")}
                  </Link>
                  <span className="text-muted">
                    <EventTime time={toTime(occurrence)} />
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        )}
        {event.visibility === "public" && !hidden && (
          <Section title={t("hide.title")}>
            <p>{t("hide.description")}</p>
            <ActionForm
              action={hideEventAction}
              values={{ eventId: event.id }}
              submit={t("hide.submit")}
            />
          </Section>
        )}
        <ChangeSection changes={changes} />
      </div>
    </>
  );
}
