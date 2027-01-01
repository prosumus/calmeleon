import type { OrgUnit } from "@calmeleon/db";
import { useTranslations } from "next-intl";

import { MAX_NAME_LENGTH, SLUG_PATTERN } from "../slug.ts";
import { TextInput } from "../text-input.tsx";

/** The fields for the names of a unit. */
export function UnitNames({ unit }: { unit?: Pick<OrgUnit, "name" | "slug"> }) {
  const t = useTranslations("admin.areas.units");
  return (
    <>
      <TextInput
        label={t("name")}
        name="name"
        isRequired
        maxLength={MAX_NAME_LENGTH}
        defaultValue={unit?.name ?? ""}
      />
      <TextInput
        label={t("slug")}
        hint={t("slugHint")}
        name="slug"
        isRequired
        maxLength={MAX_NAME_LENGTH}
        pattern={SLUG_PATTERN}
        defaultValue={unit?.slug ?? ""}
      />
    </>
  );
}
