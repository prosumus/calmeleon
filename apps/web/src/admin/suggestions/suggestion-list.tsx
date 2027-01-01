import { toTime } from "@calmeleon/db";
import { Card, Link } from "@heroui/react";
import { useTranslations } from "next-intl";

import { EventTime } from "../../components/event-time.tsx";
import { Notice } from "../../components/notice.tsx";
import { PageHeader } from "../../components/page-header.tsx";
import type { SuggestedEvent, SuggestedLabel, SuggestionState } from "../../server/suggestions.ts";
import { ActionForm } from "../action-form.tsx";
import { adminAreaPath } from "../areas.ts";
import { decideSuggestionAction } from "./actions.ts";
import { SuggestionSettings } from "./suggestion-settings.tsx";

interface SuggestionListProps {
  items: readonly SuggestedEvent[];
  /** How many events have suggestions. */
  count: number;
  /** Names of the units by ID. */
  units: ReadonlyMap<string, string>;
  /** For admins only. */
  states: readonly SuggestionState[];
}

const pathOf = (eventId: string) => `${adminAreaPath("events")}/${eventId}`;

/** What the language model suggests, and for admins how good it is. */
export function SuggestionList({ items, count, units, states }: SuggestionListProps) {
  const t = useTranslations("admin.areas.suggestions");
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <div className="grid gap-8">
        <section aria-labelledby="open" className="grid gap-3">
          <h2 id="open" className="text-xl font-semibold">
            {t("open")}
          </h2>
          <p className="max-w-3xl">{t("intro")}</p>
          {count === 0 ? (
            <Notice>{t("empty")}</Notice>
          ) : (
            <p className="text-muted">
              {t("count", { count })}{" "}
              {items.length < count && t("limited", { shown: items.length })}
            </p>
          )}
          <ul className="grid gap-4">
            {items.map(({ event, suggestions }) => {
              const title = event.title || t("noTitle");
              return (
                <li key={event.id}>
                  <Card>
                    <h3 className="min-w-0 font-semibold break-words">
                      <Link href={pathOf(event.id)}>{title}</Link>
                    </h3>
                    <p>
                      <EventTime time={toTime(event)} />
                    </p>
                    {event.location !== null && <p className="break-words">{event.location}</p>}
                    <ul className="grid gap-4">
                      {suggestions.map((suggestion) => (
                        <li key={suggestion.id}>
                          <SuggestionRow suggestion={suggestion} title={title} units={units} />
                        </li>
                      ))}
                    </ul>
                  </Card>
                </li>
              );
            })}
          </ul>
        </section>
        {states.map((state) => (
          <SuggestionSettings key={state.kind} state={state} />
        ))}
      </div>
    </>
  );
}

interface SuggestionRowProps {
  suggestion: SuggestedLabel;
  title: string;
  units: SuggestionListProps["units"];
}

function SuggestionRow({
  suggestion: { id, kind, value, score, basedOn, others },
  title,
  units,
}: SuggestionRowProps) {
  const t = useTranslations("admin.areas.suggestions");
  const label = kind === "unit" ? (units.get(value) ?? value) : value;
  return (
    <div className="grid gap-2 border-t border-border pt-3">
      <p className="break-words">
        {t(`kinds.${kind}`)} <strong>{label}</strong>
      </p>
      <p className="text-muted">{t("score", { score })}</p>
      <p className="break-words">
        {t("basedOn")}{" "}
        {basedOn.map((event, index) => (
          <span key={event.id}>
            {index > 0 && ", "}
            <Link href={pathOf(event.id)}>{event.title || t("noTitle")}</Link>
          </span>
        ))}{" "}
        {others > 0 && t(basedOn.length > 0 ? "others" : "onlyOthers", { count: others })}
      </p>
      <div className="flex flex-wrap gap-3">
        <ActionForm
          action={decideSuggestionAction}
          values={{ suggestionId: id, verdict: "accepted" }}
          submit={t("accept")}
          submitLabel={t("acceptLabel", { label, title })}
        />
        <ActionForm
          action={decideSuggestionAction}
          values={{ suggestionId: id, verdict: "rejected" }}
          submit={t("reject")}
          submitLabel={t("rejectLabel", { label, title })}
          variant="tertiary"
        />
      </div>
    </div>
  );
}
