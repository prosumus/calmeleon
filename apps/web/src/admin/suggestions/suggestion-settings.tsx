import { useTranslations } from "next-intl";

import { SelectField } from "../../components/select-field.tsx";
import type { SuggestionState } from "../../server/suggestions.ts";
import { EditForm } from "../edit-form.tsx";
import { Section } from "../section.tsx";
import { TextInput } from "../text-input.tsx";
import { setLimitsAction } from "./actions.ts";

/** How good one kind of suggestion is, and from when on people see it. */
export function SuggestionSettings({ state }: { state: SuggestionState }) {
  const t = useTranslations("admin.areas.suggestions.settings");
  const { kind, isEnabled, isShown, checked, right, checkedAt, accepted, rejected } = state;
  const status = !isEnabled
    ? "off"
    : isShown
      ? "shown"
      : checkedAt === null
        ? "unchecked"
        : "hidden";
  const isDuplicate = kind === "duplicate";
  return (
    <Section title={t(`title.${kind}`)}>
      <p>{t(status === "shown" && isDuplicate ? "onReviewList" : status)}</p>
      {checkedAt !== null && (
        <p>
          {checked === 0 ? t("noQuality") : t("quality", { checked, precision: right / checked })}
        </p>
      )}
      <p>{t(isDuplicate ? "decidedPairs" : "decided", { accepted, rejected })}</p>
      <EditForm action={setLimitsAction} values={{ kind }} submit={t("submit")}>
        <SelectField
          label={t("isEnabled")}
          name="isEnabled"
          defaultValue={String(isEnabled)}
          options={[
            { id: "true", label: t("enabled") },
            { id: "false", label: t("disabled") },
          ]}
        />
        {!isDuplicate && (
          <>
            <TextInput
              label={t("requiredDecisions")}
              hint={t("requiredDecisionsHint")}
              name="requiredDecisions"
              inputMode="numeric"
              isRequired
              defaultValue={String(state.requiredDecisions)}
            />
            <TextInput
              label={t("requiredPercent")}
              name="requiredPercent"
              inputMode="numeric"
              isRequired
              defaultValue={String(Math.round(state.requiredPrecision * 100))}
            />
          </>
        )}
      </EditForm>
    </Section>
  );
}
