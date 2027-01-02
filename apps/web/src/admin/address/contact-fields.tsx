import type { OrgUnit } from "@calmeleon/db";
import { useTranslations } from "next-intl";

import { TextInput } from "../text-input.tsx";
import { MAX_CONTACT, MAX_MAP_URL } from "./address-options.ts";

/** The fields for the contact data of a place or an organisation. Nobody else gets to see them. */
export function ContactFields({
  contact,
}: {
  contact: Pick<OrgUnit, "email" | "phone" | "website">;
}) {
  const t = useTranslations("admin.address");
  return (
    <>
      <TextInput
        label={t("email")}
        hint={t("contactHint")}
        name="email"
        inputMode="email"
        maxLength={MAX_CONTACT}
        defaultValue={contact.email ?? ""}
      />
      <TextInput
        label={t("phone")}
        name="phone"
        inputMode="tel"
        maxLength={MAX_CONTACT}
        defaultValue={contact.phone ?? ""}
      />
      <TextInput
        label={t("website")}
        name="website"
        inputMode="url"
        maxLength={MAX_MAP_URL}
        defaultValue={contact.website ?? ""}
      />
    </>
  );
}
