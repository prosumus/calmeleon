import { type EventFilter, filterKeys } from "@calmeleon/core";
import { useTranslations } from "next-intl";

import type { FilterChoices } from "../../server/calendars.ts";

/** A filter in words. */
export function FilterSummary({
  filter,
  choices,
}: {
  filter: EventFilter;
  choices: FilterChoices;
}) {
  const t = useTranslations("admin.areas.calendars.form");
  const names = new Map([...choices.units, ...choices.sources, ...choices.places]);
  const used = filterKeys.filter((key) => filter[key]);
  if (used.length === 0) return <p>{t("noFilter")}</p>;
  return (
    <dl className="grid gap-2">
      {used.map((key) => (
        <div key={key}>
          <dt className="text-muted">{t(`fields.${key}`)}</dt>
          <dd className="break-words">
            {(filter[key] ?? [])
              .map((value) =>
                /unit|source|place/.test(key) ? (names.get(value) ?? t("missing")) : value,
              )
              .join(", ")}
          </dd>
        </div>
      ))}
    </dl>
  );
}
