"use client";

import { Button, Checkbox, Form } from "@heroui/react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { type PlaceChoice, PlaceField } from "../../components/place-field.tsx";
import { SelectField } from "../../components/select-field.tsx";
import { TextInput } from "../text-input.tsx";
import { useEditForm } from "../use-edit-form.ts";
import { correctEventAction } from "./actions.ts";
import { type EventFormValues, NO_UNIT, YES } from "./event-form-values.ts";

interface EventFormProps {
  eventId: string;
  /** What is published at the moment. */
  values: EventFormValues;
  /** The dates of a series cannot be corrected. */
  hasTime: boolean;
  /** The units that the event can have, as ID and name. */
  units: readonly (readonly [string, string])[];
  /** Whether the event can be left without a unit. */
  allowNoUnit: boolean;
  places: readonly PlaceChoice[];
  /** Highest number of characters by field. */
  limits: Record<"title" | "description" | "location" | "url" | "organizerName", number>;
}

/** All fields of an event. Those that are changed become corrections. */
export function EventForm({ eventId, values, ...fields }: EventFormProps) {
  const t = useTranslations("admin.forms");
  const { isDone, isPending, error, formProps } = useEditForm(correctEventAction);
  const seen = JSON.stringify(values);
  return (
    <Form {...formProps} className="grid justify-items-start gap-5">
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="seen" value={seen} />
      {/* When something else is published, for example after an undo, the fields start anew. */}
      <Fields key={seen} values={values} {...fields} />
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" isPending={isPending}>
          {t("save")}
        </Button>
        {isDone && <p role="status">{t("saved")}</p>}
      </div>
    </Form>
  );
}

function Fields({
  values,
  hasTime,
  units,
  allowNoUnit,
  places,
  limits,
}: Omit<EventFormProps, "eventId">) {
  const t = useTranslations("admin.areas.events");
  const unitOptions = [
    ...(allowNoUnit ? [{ id: NO_UNIT, label: t("noUnit") }] : []),
    ...units.map(([id, label]) => ({ id, label })),
  ];
  return (
    <>
      <TextInput
        label={t("fields.title")}
        name="title"
        isRequired={values.title !== ""}
        maxLength={limits.title}
        defaultValue={values.title}
      />
      {hasTime ? (
        <TimeFields values={values} />
      ) : (
        <p className="text-muted">{t("form.seriesTime")}</p>
      )}
      <TextInput
        label={t("fields.location")}
        hint={t("form.locationHint")}
        name="location"
        maxLength={limits.location}
        defaultValue={values.location}
      />
      <PlaceField
        label={t("fields.placeId")}
        hint={t("form.placeIdHint")}
        name="placeId"
        places={places}
        defaultValue={values.placeId}
      />
      <TextInput
        label={t("fields.description")}
        name="description"
        isLong
        maxLength={limits.description}
        defaultValue={values.description}
      />
      <TextInput
        label={t("fields.url")}
        hint={t("form.urlHint")}
        name="url"
        inputMode="url"
        maxLength={limits.url}
        defaultValue={values.url}
      />
      <TextInput
        label={t("fields.organizerName")}
        hint={t("form.organizerNameHint")}
        name="organizerName"
        maxLength={limits.organizerName}
        defaultValue={values.organizerName}
      />
      <TextInput
        label={t("fields.categories")}
        hint={t("form.categoriesHint")}
        name="categories"
        isLong
        defaultValue={values.categories}
      />
      <SelectField
        label={t("fields.unitId")}
        hint={t("form.unitIdHint")}
        name="unitId"
        defaultValue={values.unitId}
        options={unitOptions}
      />
      <SelectField
        label={t("fields.status")}
        name="status"
        defaultValue={values.status}
        options={(["confirmed", "tentative", "cancelled"] as const).map((id) => ({
          id,
          label: t(`status.${id}`),
        }))}
      />
    </>
  );
}

const SIDES = ["start", "end"] as const;

function TimeFields({ values }: { values: EventFormValues }) {
  const t = useTranslations("admin.areas.events.form");
  const [isAllDay, setIsAllDay] = useState(values.allDay === YES);
  return (
    <fieldset className="grid w-full gap-3">
      <legend className="mb-2 font-medium">{t("time")}</legend>
      <input type="hidden" name="timeZone" value={values.timeZone} />
      <Checkbox name="allDay" value={YES} isSelected={isAllDay} onChange={setIsAllDay}>
        <Checkbox.Content>
          <Checkbox.Control>
            <Checkbox.Indicator />
          </Checkbox.Control>
          {t("allDay")}
        </Checkbox.Content>
      </Checkbox>
      {SIDES.map((side) => (
        <div key={side} className="grid gap-3 sm:max-w-md sm:grid-cols-2">
          <TextInput
            label={t(`${side}Date`)}
            name={`${side}Date`}
            type="date"
            isRequired
            defaultValue={values[`${side}Date`]}
          />
          {!isAllDay && (
            <TextInput
              label={t(`${side}Time`)}
              name={`${side}Time`}
              type="time"
              isRequired
              defaultValue={values[`${side}Time`]}
            />
          )}
        </div>
      ))}
      {!isAllDay && <p className="text-muted">{t("timeZone", { timeZone: values.timeZone })}</p>}
    </fieldset>
  );
}
