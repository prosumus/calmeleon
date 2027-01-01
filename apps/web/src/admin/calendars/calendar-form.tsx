"use client";

import type { PublishedCalendar } from "@calmeleon/db";
import { Button, Form } from "@heroui/react";
import { useTranslations } from "next-intl";
import { useRef } from "react";

import { SelectField } from "../../components/select-field.tsx";
import type { FilterChoices } from "../../server/calendars.ts";
import { MAX_NAME_LENGTH, SLUG_PATTERN } from "../slug.ts";
import { TextInput } from "../text-input.tsx";
import { useEditForm } from "../use-edit-form.ts";
import { previewCalendarAction, saveCalendarAction } from "./actions.ts";
import { FilterFields } from "./filter-fields.tsx";
import { PreviewList } from "./preview-list.tsx";

interface CalendarFormProps {
  /** The calendar to change; without one, the form adds a new one. */
  calendar?: PublishedCalendar;
  /** The units that the user may edit, as ID and name. */
  units: readonly (readonly [string, string])[];
  choices: FilterChoices;
}

/** All settings of a published calendar, with a preview of its events before it is saved. */
export function CalendarForm({ calendar, units, choices }: CalendarFormProps) {
  const t = useTranslations("admin.areas.calendars.form");
  const tPreview = useTranslations("admin.areas.calendars.preview");
  const tForms = useTranslations("admin.forms");
  const form = useRef<HTMLFormElement>(null);
  const save = useEditForm(saveCalendarAction);
  const preview = useEditForm(previewCalendarAction);
  const owner = calendar?.ownerUnitId ?? (units.length === 1 ? units[0]?.[0] : undefined);

  return (
    <Form
      {...save.formProps}
      ref={form}
      validationErrors={{
        ...preview.formProps.validationErrors,
        ...save.formProps.validationErrors,
      }}
      className="grid justify-items-start gap-5"
    >
      {calendar && <input type="hidden" name="calendarId" value={calendar.id} />}
      <TextInput
        label={t("name")}
        hint={t("nameHint")}
        name="name"
        isRequired
        maxLength={MAX_NAME_LENGTH}
        defaultValue={calendar?.name ?? ""}
      />
      {!calendar && (
        <TextInput
          label={t("slug")}
          hint={t("slugHint")}
          name="slug"
          isRequired
          maxLength={MAX_NAME_LENGTH}
          pattern={SLUG_PATTERN}
        />
      )}
      <SelectField
        label={t("ownerUnitId")}
        hint={t("ownerUnitIdHint")}
        name="ownerUnitId"
        placeholder={t("choose")}
        options={units.map(([id, label]) => ({ id, label }))}
        {...(owner === undefined ? {} : { defaultValue: owner })}
      />
      <FilterFields filter={calendar?.filter ?? {}} choices={choices} />
      <div role="status" className="grid gap-2">
        {preview.isPending ? (
          <p>{tPreview("running")}</p>
        ) : preview.error !== undefined ? (
          <p className="text-danger">{preview.error}</p>
        ) : (
          preview.state.result && (
            <>
              <h2 className="text-lg font-semibold">{tPreview("title")}</h2>
              <PreviewList {...preview.state.result} />
            </>
          )
        )}
      </div>
      {save.error && (
        <p role="alert" className="text-danger">
          {save.error}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" isPending={save.isPending}>
          {tForms("save")}
        </Button>
        <Button
          variant="secondary"
          isPending={preview.isPending}
          onPress={() => form.current && preview.send(form.current)}
        >
          {tPreview("submit")}
        </Button>
      </div>
    </Form>
  );
}
