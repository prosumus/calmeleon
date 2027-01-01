import type { EventSummary } from "@calmeleon/core";
import type { RuleSetPreview } from "@calmeleon/pipeline";
import { Card } from "@heroui/react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { EventTime } from "../../components/event-time.tsx";

const LIMIT = 50;

interface PreviewProps {
  preview: RuleSetPreview;
  /** Names of the units by path. */
  units: ReadonlyMap<string, string>;
}

/** Lists what a version of the rules changes about the published events. */
export function Preview({ preview, units }: PreviewProps) {
  const t = useTranslations("admin.areas.rules.preview");
  const { possibleDuplicates, failures } = preview;
  const unitName = (path: string | null) =>
    path === null ? t("noUnit") : (units.get(path) ?? path);
  const titles = (events: readonly EventSummary[]) =>
    events.map(({ title }) => t("quoted", { title: title ?? t("noTitle") })).join(", ");
  const lists = [
    list("dropped", preview.dropped, (event) => ({ event })),
    list("restored", preview.restored, (event) => ({ event, note: unitName(event.unit) })),
    list("reassigned", preview.reassigned, ({ event, unit }) => ({
      event,
      note: t("fromTo", { from: unitName(event.unit), to: unitName(unit) }),
    })),
    list("merged", preview.merged, ({ event, from }) => ({
      event,
      note: t("mergedFrom", { titles: titles(from) }),
    })),
    list("split", preview.split, ({ event, into }) => ({
      event,
      note: t("splitInto", { titles: titles(into) }),
    })),
    list("changed", preview.changed, ({ event, after, fields }) => ({
      event,
      note:
        t("changedFields", { fields: fields.map((field) => t(`fields.${field}`)).join(", ") }) +
        (after.title === event.title ? "" : ` ${t("newTitle", { title: titles([after]) })}`),
    })),
  ].filter(({ count }) => count > 0);

  return (
    <section aria-labelledby="preview" className="grid gap-4">
      <h2 id="preview" className="text-xl font-semibold">
        {t("title")}
      </h2>
      <p>{lists.length === 0 ? t("nothing") : t("description")}</p>
      <p>{t("duplicates", possibleDuplicates)}</p>
      {failures.length > 0 && (
        <Card role="region" aria-label={t("failures.title")}>
          <h3 className="font-semibold">{t("failures.title")}</h3>
          <ul className="list-disc pl-5">
            {failures.map(({ rule, code, events }, index) => (
              <li key={index}>{t(`failures.${code}`, { rule, count: events })}</li>
            ))}
          </ul>
        </Card>
      )}
      {lists.map(({ kind, count, entries }) => (
        <Card key={kind} role="region" aria-labelledby={`preview-${kind}`}>
          <h3 id={`preview-${kind}`} className="font-semibold">
            {t(`lists.${kind}`, { count })}
          </h3>
          {entries.length < count && (
            <p className="text-muted">{t("limited", { shown: entries.length })}</p>
          )}
          <ul className="grid gap-2">
            {entries.map(({ event, note }, index) => (
              <li key={index} className="min-w-0 break-words">
                <span className="font-medium">{event.title ?? t("noTitle")}</span>{" "}
                <span className="text-muted">
                  <EventTime time={event.time} />
                </span>
                {note !== undefined && <p>{note}</p>}
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </section>
  );
}

interface Entry {
  event: EventSummary;
  note?: ReactNode;
}

function list<Kind extends string, Item>(
  kind: Kind,
  items: readonly Item[],
  toEntry: (item: Item) => Entry,
): { kind: Kind; count: number; entries: Entry[] } {
  return { kind, count: items.length, entries: items.slice(0, LIMIT).map(toEntry) };
}
