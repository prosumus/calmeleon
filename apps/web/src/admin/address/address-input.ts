import type { Address, AddressOrigin } from "@calmeleon/core";
import { z } from "zod";

import { formatCoordinates, MAX_ADDRESS, MAX_CONTACT, MAX_MAP_URL } from "./address-options.ts";

/** A link to a map: any web page, but nothing that a browser would run. */
export const mapUrl = z.url({ protocol: /^https$/ }).max(MAX_MAP_URL);

/** As maps show them: latitude and longitude with decimal points. */
const coordinates = z
  .string()
  .trim()
  .transform((value, context) => {
    if (value === "") return { latitude: null, longitude: null };
    const match = /^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/.exec(value);
    const [latitude, longitude] = [Number(match?.[1]), Number(match?.[2])];
    if (!match || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
      context.addIssue({ code: "custom", message: "Not a latitude and a longitude" });
      return z.NEVER;
    }
    return { latitude, longitude };
  });

/** What `AddressFields` sends. */
const fields = {
  address: z
    .string()
    .trim()
    .max(MAX_ADDRESS)
    .transform((value) => value || null),
  coordinates,
  mapUrl: z.union([z.literal("").transform(() => null), mapUrl]),
};

/** What a lookup at Google filled in, as `AddressFields` sends it along. */
const origin = {
  googlePlaceId: z
    .string()
    .max(1_000)
    .transform((value) => value || null)
    .optional(),
  /** The coordinates that Google gave. Whoever changes them makes them their own. */
  googleCoordinates: z.string().max(100).optional(),
};

/** The form for an address. Kinds of places without one send nothing. */
export const addressForm = { ...fields, ...origin };

const contact = z
  .string()
  .trim()
  .max(MAX_CONTACT)
  .transform((value) => value || null)
  .optional();

/** What `ContactFields` sends. Feeds write e-mail addresses and numbers in many ways. */
export const contactForm = {
  email: contact,
  phone: contact,
  website: z
    .union([z.literal("").transform(() => null), z.url({ protocol: /^https?$/ }).max(MAX_MAP_URL)])
    .optional(),
};

interface AddressEntries {
  address?: string | null | undefined;
  coordinates?: Pick<Address, "latitude" | "longitude"> | undefined;
  mapUrl?: string | null | undefined;
  googlePlaceId?: string | null | undefined;
  googleCoordinates?: string | undefined;
}

/** What the fields say about the address and where it comes from. */
export function readAddress({
  address,
  coordinates,
  mapUrl,
  googlePlaceId,
  googleCoordinates,
}: AddressEntries): Partial<Address & AddressOrigin> {
  return {
    ...(address !== undefined && { address }),
    ...(mapUrl !== undefined && { mapUrl }),
    ...coordinates,
    ...(googlePlaceId !== undefined && { googlePlaceId }),
    ...(coordinates &&
      googleCoordinates !== undefined && {
        coordinatesFromGoogle:
          coordinates.latitude !== null && formatCoordinates(coordinates) === googleCoordinates,
      }),
  };
}
