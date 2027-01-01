"use client";

import { Button, Label, ListBox, SearchField, Select } from "@heroui/react";
import { useTranslations } from "next-intl";
import { debounce, useQueryStates } from "nuqs";

import { filterOf, viewParsers } from "./view-state.ts";

interface Option {
  id: string;
  label: string;
}

/** The fields that choose events. Everything they hold is in the address. */
export function FilterBar({
  units,
  places,
  categories,
}: {
  units: Option[];
  places: Option[];
  categories: Option[];
}) {
  const t = useTranslations("calendar.filter");
  // `shallow` is off, because the server chooses the events.
  const [state, setState] = useQueryStates(viewParsers, { shallow: false, history: "push" });
  const filter = filterOf(state);
  const names = new Map([...units, ...places].map(({ id, label }) => [id, label]));
  const excluded = [
    ...state["-unit"].map((path) => names.get(path) ?? path),
    ...state["-category"],
    ...state["-place"].map((id) => names.get(id) ?? id),
    ...state["-location"],
    ...state["-q"],
  ];

  const changeText = (field: "q" | "location") => (text: string) =>
    void setState(
      { [field]: text === "" ? null : [text], cursor: null },
      { history: "replace", limitUrlUpdates: debounce(text === "" ? 0 : 400) },
    );
  const choose = (field: "unit" | "category" | "place") => (values: string[]) =>
    void setState({ [field]: values.length === 0 ? null : values, cursor: null });
  const reset = () =>
    void setState({
      unit: null,
      category: null,
      place: null,
      location: null,
      q: null,
      "-unit": null,
      "-category": null,
      "-place": null,
      "-location": null,
      "-q": null,
      cursor: null,
    });

  return (
    <search
      aria-label={t("label")}
      className="mb-6 grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-3"
    >
      <TextFilter
        label={t("q")}
        placeholder={t("qPlaceholder")}
        value={state.q[0] ?? ""}
        onChange={changeText("q")}
      />
      <TextFilter
        label={t("location")}
        value={state.location[0] ?? ""}
        onChange={changeText("location")}
      />
      {(places.length > 0 || state.place.length > 0) && (
        <ChoiceFilter
          label={t("place")}
          placeholder={t("all")}
          options={places}
          value={state.place}
          onChange={choose("place")}
        />
      )}
      <ChoiceFilter
        label={t("unit")}
        placeholder={t("all")}
        options={units}
        value={state.unit}
        onChange={choose("unit")}
      />
      <ChoiceFilter
        label={t("category")}
        placeholder={t("all")}
        options={categories}
        value={state.category}
        onChange={choose("category")}
      />
      {Object.keys(filter).length > 0 && (
        <div className="flex flex-wrap items-center gap-4 sm:col-span-full">
          {excluded.length > 0 && <p>{t("excluded", { values: excluded.join(", ") })}</p>}
          <Button variant="secondary" onPress={reset}>
            {t("reset")}
          </Button>
        </div>
      )}
    </search>
  );
}

interface TextFilterProps {
  label: string;
  placeholder?: string;
  value: string;
  onChange: (text: string) => void;
}

function TextFilter({ label, placeholder, value, onChange }: TextFilterProps) {
  return (
    <SearchField value={value} onChange={onChange} maxLength={200} fullWidth>
      <Label>{label}</Label>
      <SearchField.Group>
        <SearchField.SearchIcon />
        <SearchField.Input {...(placeholder === undefined ? {} : { placeholder })} />
        <SearchField.ClearButton />
      </SearchField.Group>
    </SearchField>
  );
}

interface ChoiceFilterProps {
  label: string;
  placeholder: string;
  options: Option[];
  value: string[];
  onChange: (values: string[]) => void;
}

function ChoiceFilter({ label, placeholder, options, value, onChange }: ChoiceFilterProps) {
  return (
    <Select
      selectionMode="multiple"
      value={value}
      onChange={(keys) => onChange(keys.map(String))}
      placeholder={placeholder}
      fullWidth
    >
      <Label>{label}</Label>
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox selectionMode="multiple">
          {options.map((option) => (
            <ListBox.Item key={option.id} id={option.id} textValue={option.label}>
              {option.label}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}
