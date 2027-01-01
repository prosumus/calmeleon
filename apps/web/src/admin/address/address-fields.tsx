"use client";

import type { Address, AddressOrigin } from "@calmeleon/core";
import type { FoundAddress } from "@calmeleon/db";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { TextInput } from "../text-input.tsx";
import { formatCoordinates, MAX_ADDRESS, MAX_MAP_URL } from "./address-options.ts";
import { AddressLookup } from "./address-lookup.tsx";
import { type AddressValues, fillIn } from "./fill-in.ts";

interface AddressFieldsProps {
  address: Address & AddressOrigin;
  label: string;
  hint: string;
  /** Whether Google can be asked. */
  canLookUp: boolean;
  /** Whether the field has only street and number, because the town is known. */
  isStreetOnly?: boolean;
}

/** The fields for the address of a place or an organisation. */
export function AddressFields({
  address,
  label,
  hint,
  canLookUp,
  isStreetOnly = false,
}: AddressFieldsProps) {
  const t = useTranslations("admin.address");
  const coordinates = formatCoordinates(address);
  const [values, setValues] = useState<AddressValues>({
    address: address.address ?? "",
    coordinates,
    mapUrl: address.mapUrl ?? "",
    googlePlaceId: address.googlePlaceId ?? "",
    googleCoordinates: address.coordinatesFromGoogle ? coordinates : "",
  });
  // The fields keep what people type. Another key makes them start anew with what was found.
  const [version, setVersion] = useState(0);
  const choose = (found: FoundAddress, form: FormData) => {
    setValues(fillIn(found, form, isStreetOnly));
    setVersion(version + 1);
  };
  return (
    <>
      <TextInput
        key={`address-${version}`}
        label={label}
        hint={hint}
        name="address"
        maxLength={MAX_ADDRESS}
        defaultValue={values.address}
      />
      {canLookUp && <AddressLookup onChoose={choose} />}
      <TextInput
        key={`coordinates-${version}`}
        label={t("coordinates")}
        hint={t("coordinatesHint")}
        name="coordinates"
        defaultValue={values.coordinates}
      />
      <TextInput
        key={`mapUrl-${version}`}
        label={t("mapUrl")}
        hint={t("mapUrlHint")}
        name="mapUrl"
        inputMode="url"
        maxLength={MAX_MAP_URL}
        defaultValue={values.mapUrl}
      />
      <input type="hidden" name="googlePlaceId" value={values.googlePlaceId} />
      <input type="hidden" name="googleCoordinates" value={values.googleCoordinates} />
    </>
  );
}
