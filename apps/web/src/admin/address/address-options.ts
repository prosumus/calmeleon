import type { Address } from "@calmeleon/core";

// What the browser needs as well, apart from the checks.

export const MAX_ADDRESS = 200;
export const MAX_CONTACT = 200;
export const MAX_MAP_URL = 2_000;

export const formatCoordinates = ({
  latitude,
  longitude,
}: Pick<Address, "latitude" | "longitude">) =>
  latitude === null || longitude === null ? "" : `${latitude}, ${longitude}`;
