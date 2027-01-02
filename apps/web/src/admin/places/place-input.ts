import { locationKey, type PlaceKind, placeKinds } from "@calmeleon/core";
import { z } from "zod";

import { addressForm, contactForm, readAddress } from "../address/address-input.ts";
import { MAX_ALIASES, MAX_NEW_PLACES, MAX_PLACE_TEXT, TOP } from "./place-options.ts";

/** One entry per line, without empty lines and repetitions. */
const lines = (max: number) =>
  z
    .string()
    .transform((text) => [
      ...new Set(text.split(/\r?\n/).flatMap((line) => line.replace(/\s+/gu, " ").trim() || [])),
    ])
    .pipe(z.array(z.string().max(MAX_PLACE_TEXT)).max(max));

const text = z.string().trim().max(MAX_PLACE_TEXT);

const kind = z.enum(placeKinds satisfies readonly PlaceKind[]);

export const NewPlaces = z
  .object({
    parentId: z.union([z.literal(TOP).transform(() => null), z.uuid()]),
    kind,
    names: lines(MAX_NEW_PLACES).refine((names) => names.length > 0),
  })
  .transform(({ names, ...place }) => names.map((name) => ({ ...place, name })));

/** The form sends an address and coordinates only for kinds that have them. */
export const PlaceSettings = z
  .object({
    placeId: z.uuid(),
    name: text.min(1),
    kind,
    aliases: lines(MAX_ALIASES),
    address: addressForm.address.optional(),
    coordinates: addressForm.coordinates.optional(),
    mapUrl: addressForm.mapUrl.optional(),
    googlePlaceId: addressForm.googlePlaceId,
    googleCoordinates: addressForm.googleCoordinates,
    ...contactForm,
  })
  .transform(({ placeId, name, kind, aliases, email, phone, website, ...address }) => ({
    placeId,
    settings: {
      ...{ name, kind, aliases },
      ...readAddress(address),
      ...(email !== undefined && { email }),
      ...(phone !== undefined && { phone }),
      ...(website !== undefined && { website }),
    },
  }));

export const PlaceMove = z.object({ placeId: z.uuid(), parentId: z.uuid() });

/** The choice of a place that can be left empty. */
export const optionalPlace = z.union([z.literal("").transform(() => null), z.uuid()]);

export const PlaceText = z.object({
  text: z.string().refine((value) => locationKey(value) !== ""),
  placeId: optionalPlace,
});
