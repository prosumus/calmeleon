"use client";

import type { Source } from "@calmeleon/db";
import { Button, Form } from "@heroui/react";
import { useTranslations } from "next-intl";
import { useRef } from "react";

import { type PlaceChoice, PlaceField } from "../../components/place-field.tsx";
import { SelectField } from "../../components/select-field.tsx";
import { MAX_NAME_LENGTH, SLUG_PATTERN } from "../slug.ts";
import { TextInput } from "../text-input.tsx";
import { useEditForm } from "../use-edit-form.ts";
import { saveSourceAction, testSourceAction } from "./actions.ts";
import { FeedTest } from "./feed-test.tsx";
import { INTERVALS, MAX_PERMISSION_LENGTH, MAX_URL_LENGTH, NO_UNIT } from "./source-options.ts";

interface SourceFormProps {
  /** The source to change; without one, the form adds a new one. */
  source?: Source;
  /** The units that the user may edit, as ID and name. */
  units: readonly (readonly [string, string])[];
  /** Whether the source may belong to no unit. */
  mayOmitUnit: boolean;
  places: readonly PlaceChoice[];
  defaultTimeZone: string;
}

/** All settings of a source, with a test of the link before it is saved. */
export function SourceForm({
  source,
  units,
  mayOmitUnit,
  places,
  defaultTimeZone,
}: SourceFormProps) {
  const t = useTranslations("admin.areas.sources.form");
  const tTest = useTranslations("admin.areas.sources.test");
  const tForms = useTranslations("admin.forms");
  const form = useRef<HTMLFormElement>(null);
  const save = useEditForm(saveSourceAction);
  const test = useEditForm(testSourceAction);

  const options = units.map(([id, label]) => ({ id, label }));
  const owners = mayOmitUnit ? [{ id: NO_UNIT, label: t("noOwner") }, ...options] : options;
  // A choice is made in advance only if there is no other.
  const onlyOwner = owners.length === 1 ? owners[0]?.id : undefined;
  const owner = source ? (source.ownerUnitId ?? NO_UNIT) : onlyOwner;
  const interval = source?.intervalMinutes ?? 60;
  const intervals = [...new Set([...INTERVALS, interval])].sort((a, b) => a - b);

  return (
    <Form
      {...save.formProps}
      ref={form}
      validationErrors={{
        ...test.formProps.validationErrors,
        ...save.formProps.validationErrors,
      }}
      className="grid justify-items-start gap-5"
    >
      {source && <input type="hidden" name="sourceId" value={source.id} />}
      <TextInput
        label={t("name")}
        name="name"
        isRequired
        maxLength={MAX_NAME_LENGTH}
        defaultValue={source?.name ?? ""}
      />
      <TextInput
        label={t("url")}
        hint={t("urlHint")}
        name="url"
        type="url"
        isRequired
        maxLength={MAX_URL_LENGTH}
        defaultValue={source?.url ?? ""}
      />
      <SelectField
        label={t("ownerUnitId")}
        hint={t(mayOmitUnit ? "ownerUnitIdHintAdmin" : "ownerUnitIdHint")}
        name="ownerUnitId"
        placeholder={t("choose")}
        options={owners}
        {...(owner === undefined ? {} : { defaultValue: owner })}
      />
      <TextInput
        label={t("publishPermission")}
        hint={t("publishPermissionHint")}
        name="publishPermission"
        isLong
        maxLength={MAX_PERMISSION_LENGTH}
        defaultValue={source?.publishPermission ?? ""}
      />
      <TextInput
        label={t("slug")}
        hint={t("slugHint")}
        name="slug"
        isRequired
        maxLength={MAX_NAME_LENGTH}
        pattern={SLUG_PATTERN}
        defaultValue={source?.slug ?? ""}
      />
      <h2 className="text-lg font-semibold">{t("more")}</h2>
      <SelectField
        label={t("defaultUnitId")}
        hint={t("defaultUnitIdHint")}
        name="defaultUnitId"
        defaultValue={source?.defaultUnitId ?? NO_UNIT}
        options={[{ id: NO_UNIT, label: t("noUnit") }, ...options]}
      />
      <PlaceField
        label={t("defaultPlaceId")}
        hint={t("defaultPlaceIdHint")}
        name="defaultPlaceId"
        places={places}
        defaultValue={source?.defaultPlaceId ?? ""}
      />
      <SelectField
        label={t("intervalMinutes")}
        name="intervalMinutes"
        defaultValue={String(interval)}
        options={intervals.map((minutes) => ({
          id: String(minutes),
          label: t("interval", { minutes: String(minutes) }),
        }))}
      />
      <TextInput
        label={t("priority")}
        hint={t("priorityHint")}
        name="priority"
        isRequired
        pattern="-?[0-9]{1,3}"
        defaultValue={String(source?.priority ?? 0)}
      />
      <TextInput
        label={t("timeZone")}
        hint={t("timeZoneHint")}
        name="timeZone"
        isRequired
        defaultValue={source?.timeZone ?? defaultTimeZone}
      />
      <FeedTest
        isPending={test.isPending}
        {...(test.error === undefined ? {} : { error: test.error })}
        {...(test.state.result ? { result: test.state.result } : {})}
      />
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
          isPending={test.isPending}
          onPress={() => form.current && test.send(form.current)}
        >
          {tTest("submit")}
        </Button>
      </div>
    </Form>
  );
}
