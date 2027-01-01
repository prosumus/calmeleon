import type { Address } from "@calmeleon/core";
import { useTranslations } from "next-intl";

import { TextInput } from "../text-input.tsx";
import { formatCoordinates, MAX_ADDRESS, MAX_MAP_URL } from "./address-input.ts";

interface AddressFieldsProps {
  address: Address;
  label: string;
  hint: string;
}

/** The fields for the address of a place or an organisation. */
export function AddressFields({ address, label, hint }: AddressFieldsProps) {
  const t = useTranslations("admin.address");
  return (
    <>
      <TextInput
        label={label}
        hint={hint}
        name="address"
        maxLength={MAX_ADDRESS}
        defaultValue={address.address ?? ""}
      />
      <TextInput
        label={t("coordinates")}
        hint={t("coordinatesHint")}
        name="coordinates"
        defaultValue={formatCoordinates(address)}
      />
      <TextInput
        label={t("mapUrl")}
        hint={t("mapUrlHint")}
        name="mapUrl"
        inputMode="url"
        maxLength={MAX_MAP_URL}
        defaultValue={address.mapUrl ?? ""}
      />
    </>
  );
}
