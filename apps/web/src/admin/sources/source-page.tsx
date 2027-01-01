import { Chip, Link } from "@heroui/react";
import { useTranslations } from "next-intl";

import { Notice } from "../../components/notice.tsx";
import { PageHeader } from "../../components/page-header.tsx";
import type { SourceDetails } from "../../server/sources.ts";
import { ActionForm } from "../action-form.tsx";
import { adminAreaPath } from "../areas.ts";
import { AutoRefresh } from "../auto-refresh.tsx";
import { ChangeSection } from "../changes/change-section.tsx";
import { DeleteForm } from "../delete-form.tsx";
import { eventListPath } from "../events/event-query.ts";
import { Section } from "../section.tsx";
import {
  acceptRemovalsAction,
  deleteSourceAction,
  requestSyncAction,
  setSourceEnabledAction,
} from "./actions.ts";
import { EventList } from "./event-list.tsx";
import { RunList } from "./run-list.tsx";
import { RunRequest } from "./run-request.tsx";
import { sourceStatus, statusColors } from "./source-status.ts";

interface SourcePageProps extends SourceDetails {
  /** Names of the units by ID. */
  units: ReadonlyMap<string, string>;
}

/** One source with its state, its events and its history. */
export function SourcePage({ source, runs, eventCount, events, changes, units }: SourcePageProps) {
  const t = useTranslations("admin.areas.sources");
  const sourceId = source.id;
  const lastRun = runs[0] ?? null;
  const lastRunId = lastRun?.id ?? "";
  const status = sourceStatus(source, lastRun);
  return (
    <>
      <PageHeader
        title={source.name}
        description={
          source.ownerUnitId === null
            ? t("noOwner")
            : t("owner", { unit: units.get(source.ownerUnitId) ?? "" })
        }
      />
      <AutoRefresh isActive={status === "new" || status === "running"} />
      <div className="grid gap-6">
        {lastRun?.outcome === "held" && (
          <Section title={t("held.title")}>
            <p>{t("held.description", { removed: lastRun.removed })}</p>
            <RunRequest
              action={acceptRemovalsAction}
              values={{ sourceId, removals: String(lastRun.removed) }}
              lastRunId={lastRunId}
              submit={t("held.accept", { removed: lastRun.removed })}
              variant="danger"
            />
          </Section>
        )}
        {source.publishPermission === null && <Notice>{t("noPermissionHint")}</Notice>}
        {source.ownerUnitId === null && source.defaultUnitId === null && (
          <Notice>
            {t("unassignedHint")}{" "}
            <Link href={eventListPath({ q: "", show: "without-unit", page: 1 })}>
              {t("unassigned")}
            </Link>
          </Notice>
        )}
        <Section title={t("sync.title")}>
          <p className="flex flex-wrap items-center gap-3">
            <Chip color={statusColors[status]}>{t(`status.${status}`)}</Chip>
            {lastRun && <span>{t("sync.lastRun", { date: lastRun.startedAt })}</span>}
          </p>
          {!source.enabled && <p>{t("sync.pausedHint")}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <RunRequest
              action={requestSyncAction}
              values={{ sourceId }}
              lastRunId={lastRunId}
              submit={t("sync.submit")}
            />
            <ActionForm
              action={setSourceEnabledAction}
              values={{ sourceId, enabled: String(!source.enabled) }}
              submit={source.enabled ? t("sync.pause") : t("sync.resume")}
            />
            <Link href={`${adminAreaPath("sources")}/${sourceId}/edit`} className="min-h-11">
              {t("sync.edit")}
            </Link>
          </div>
        </Section>
        <Section title={t("events.title")}>
          {eventCount === 0 ? (
            <p>{t("events.empty")}</p>
          ) : (
            <>
              <p className="text-muted">
                {t("events.count", { shown: events.length, total: eventCount })}
              </p>
              <EventList
                events={events.map(({ id, event }) => ({
                  key: id,
                  title: event.title,
                  time: event.time,
                  notes: (
                    <>
                      {event.recurrence && <Chip>{t("events.series")}</Chip>}
                      {event.visibility !== "public" && <Chip>{t("events.private")}</Chip>}
                      {event.status === "cancelled" && <Chip>{t("events.cancelled")}</Chip>}
                    </>
                  ),
                }))}
              />
            </>
          )}
        </Section>
        <Section title={t("runs.title")}>
          <RunList runs={runs} />
        </Section>
        <ChangeSection changes={changes} />
        <Section title={t("delete.title")}>
          <p>{t("delete.description")}</p>
          <DeleteForm
            action={deleteSourceAction}
            id={sourceId}
            name={source.name}
            submit={t("delete.submit")}
            description={t("delete.description")}
            confirm={t("delete.confirm")}
          />
        </Section>
      </div>
    </>
  );
}
