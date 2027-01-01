import type { Address } from "@calmeleon/core";
import { z } from "zod";

export const MAX_ADDRESS = 200;
export const MAX_MAP_URL = 2_000;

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

export const formatCoordinates = ({
  latitude,
  longitude,
}: Pick<Address, "latitude" | "longitude">) =>
  latitude === null || longitude === null ? "" : `${latitude}, ${longitude}`;

/** What `AddressFields` sends. */
export const addressForm = {
  address: z
    .string()
    .trim()
    .max(MAX_ADDRESS)
    .transform((value) => value || null),
  coordinates,
  mapUrl: z.union([z.literal("").transform(() => null), mapUrl]),
};
