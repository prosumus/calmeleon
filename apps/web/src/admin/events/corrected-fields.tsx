import { Chip } from "@heroui/react";
import { useTranslations } from "next-intl";

import type { CorrectedField } from "../../server/events.ts";
import { ActionForm } from "../action-form.tsx";
import { confirmCorrectionAction, undoCorrectionAction } from "./actions.ts";
import { FieldValue } from "./event-values.tsx";

interface CorrectedFieldsProps {
  eventId: string;
  corrected: readonly CorrectedField[];
  /** Names of the units by ID. */
  units: ReadonlyMap<string, string>;
  /** Names of the places by ID. */
  places: ReadonlyMap<string, string>;
}

/** What editors changed about an event, next to what its sources say. */
export function CorrectedFields({ eventId, corrected, units, places }: CorrectedFieldsProps) {
  const t = useTranslations("admin.areas.events");
  if (corrected.length === 0) return <p>{t("corrections.empty")}</p>;
  return (
    <ul className="grid gap-5">
      {corrected.map(({ field, source, own }) => {
        const name = t(`fields.${field}`);
        const show = (value: unknown) => (
          <FieldValue field={field} value={value} units={units} places={places} />
        );
        const rows: [string, unknown][] = [
          ...(own ? ([[t("corrections.value"), own.value]] as [string, unknown][]) : []),
          ...(own?.isSourceChanged
            ? ([[t("corrections.previousSource"), own.previousSource]] as [string, unknown][])
            : []),
          [t("corrections.source"), source],
        ];
        return (
          <li key={field} className="grid justify-items-start gap-2">
            <h3 className="flex flex-wrap items-center gap-2 font-semibold">
              {name}
              {own?.isSourceChanged && (
                <Chip color="warning">{t("corrections.sourceChanged")}</Chip>
              )}
            </h3>
            <dl className="grid w-full grid-cols-1 gap-x-3 sm:grid-cols-[auto_1fr]">
              {rows.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-muted">{label}</dt>
                  <dd className="min-w-0 break-words">{show(value)}</dd>
                </div>
              ))}
            </dl>
            {own?.idle && <p>{t(`corrections.idle.${own.idle}`)}</p>}
            {own ? (
              <>
                <p className="text-muted">
                  {t("corrections.by", {
                    date: own.updatedAt,
                    name: own.editor ?? t("corrections.unknownEditor"),
                  })}
                </p>
                <div className="flex flex-wrap gap-3">
                  {own.isSourceChanged && (
                    <ActionForm
                      action={confirmCorrectionAction}
                      values={{ eventId, field }}
                      submit={t("corrections.confirm")}
                      submitLabel={t("corrections.confirmLabel", { field: name })}
                    />
                  )}
                  <ActionForm
                    action={undoCorrectionAction}
                    values={{ eventId, field }}
                    submit={t("corrections.undo")}
                    submitLabel={t("corrections.undoLabel", { field: name })}
                  />
                </div>
              </>
            ) : (
              <p className="text-muted">{t("corrections.fromSeries")}</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
