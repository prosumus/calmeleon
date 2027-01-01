"use client";

import type { EventFilter, FilterField, FilterKey } from "@calmeleon/core";
import { useTranslations } from "next-intl";

import { MultiSelectField } from "../../components/multi-select-field.tsx";
import type { FilterChoice, FilterChoices } from "../../server/calendars.ts";
import { TextInput } from "../text-input.tsx";
import { filterFieldName, formFields } from "./filter-form.ts";

interface FilterFieldsProps {
  filter: EventFilter;
  choices: FilterChoices;
}

/** The form fields for a filter: what events have to fit, and what they must not. */
export function FilterFields({ filter, choices }: FilterFieldsProps) {
  const t = useTranslations("admin.areas.calendars.form");
  const choicesOf: Partial<Record<FilterField, FilterChoice[]>> = {
    unit: choices.units,
    source: choices.sources,
    place: choices.places,
    category: choices.categories,
  };
  const field = (name: FilterField, key: FilterKey) => {
    const offered = choicesOf[name];
    return offered ? (
      <MultiSelectField
        key={key}
        label={t(`fields.${key}`)}
        name={filterFieldName(key)}
        placeholder={t("any")}
        options={offered.map(([id, label]) => ({ id, label: label ?? t("missing") }))}
        defaultValue={filter[key] ?? []}
      />
    ) : (
      <TextInput
        key={key}
        label={t(`fields.${key}`)}
        hint={t("linesHint")}
        name={filterFieldName(key)}
        isLong
        defaultValue={(filter[key] ?? []).join("\n")}
      />
    );
  };
  return (
    <>
      <h2 className="text-lg font-semibold">{t("filter")}</h2>
      <p className="max-w-2xl">{t("filterHint")}</p>
      {formFields.map((name) => field(name, name))}
      <h2 className="text-lg font-semibold">{t("exclude")}</h2>
      {formFields.map((name) => field(name, `-${name}`))}
    </>
  );
}
