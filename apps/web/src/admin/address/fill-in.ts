import type { FoundAddress } from "@calmeleon/db";

import { formatCoordinates, MAX_ADDRESS } from "./address-options.ts";

/** The fields of the form, as text. */
export interface AddressValues {
  address: string;
  coordinates: string;
  mapUrl: string;
  googlePlaceId: string;
  googleCoordinates: string;
}

/** Fills in what Google found. Without coordinates to keep, those and the address stay. */
export function fillIn(found: FoundAddress, form: FormData, isStreetOnly: boolean): AddressValues {
  const typed = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value : "";
  };
  const shared = { mapUrl: found.mapUrl, googlePlaceId: found.googlePlaceId };
  if (!found.position) {
    return {
      ...shared,
      address: typed("address"),
      coordinates: typed("coordinates"),
      googleCoordinates: typed("googleCoordinates"),
    };
  }
  const coordinates = formatCoordinates(found.position);
  const address = isStreetOnly ? found.street : found.label;
  return {
    ...shared,
    address: address?.slice(0, MAX_ADDRESS) ?? typed("address"),
    coordinates,
    googleCoordinates: coordinates,
  };
}
