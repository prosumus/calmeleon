import { useTranslations } from "next-intl";

import type { PlaceChoice } from "../../components/place-field.tsx";
import { PlaceField } from "../../components/place-field.tsx";
import type { PlaceTexts } from "../../server/place-texts.ts";
import { ActionForm } from "../action-form.tsx";
import { EditForm } from "../edit-form.tsx";
import { Section } from "../section.tsx";
import { decidePlaceTextAction, undoPlaceTextAction } from "./actions.ts";

interface PlaceTextsProps extends PlaceTexts {
  places: readonly PlaceChoice[];
}

/** The texts of events whose place is not certain, and what admins decided about others. */
export function PlaceTextSections({ open, openCount, decisions, places }: PlaceTextsProps) {
  const t = useTranslations("admin.areas.places.texts");
  const labels = new Map(places);
  return (
    <>
      <Section title={t("open")}>
        {open.length === 0 ? (
          <p>{t("empty")}</p>
        ) : (
          <>
            <p>{t("description")}</p>
            {openCount > open.length && (
              <p className="text-muted">{t("more", { shown: open.length, count: openCount })}</p>
            )}
            <ul className="grid gap-6">
              {open.map(({ text, events, placeId, suggestion }) => (
                <li key={text} className="grid justify-items-start gap-3">
                  <div>
                    <h3 className="break-words font-semibold">{text}</h3>
                    <p className="text-muted">
                      {t("events", { count: events })}
                      {placeId !== null && ` ${t("current", { place: labels.get(placeId) ?? "" })}`}
                    </p>
                  </div>
                  <div className="grid w-full gap-3">
                    <EditForm action={decidePlaceTextAction} values={{ text }} submit={t("assign")}>
                      <PlaceField
                        label={suggestion === null ? t("place") : t("suggestion")}
                        name="placeId"
                        isRequired
                        places={places}
                        defaultValue={suggestion ?? ""}
                      />
                    </EditForm>
                    <ActionForm
                      action={decidePlaceTextAction}
                      values={{ text, placeId: "" }}
                      submit={t("noPlace")}
                      submitLabel={t("noPlaceLabel", { text })}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Section>
      {decisions.length > 0 && (
        <Section title={t("decided")}>
          <ul className="grid gap-4">
            {decisions.map(({ id, original, placeId }) => (
              <li key={id} className="flex flex-wrap items-center justify-between gap-3">
                <p className="min-w-0 break-words">
                  {original}
                  <span className="block text-muted">
                    {placeId === null ? t("noPlace") : labels.get(placeId)}
                  </span>
                </p>
                <ActionForm
                  action={undoPlaceTextAction}
                  values={{ id }}
                  submit={t("undo")}
                  submitLabel={t("undoLabel", { text: original })}
                />
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
