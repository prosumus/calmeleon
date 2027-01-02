import type { AddressResult, FoundAddress } from "@calmeleon/db";
import got from "got";
import type { Logger } from "pino";
import { z } from "zod";

const ENDPOINT = "https://maps.googleapis.com/maps/api/geocode/json";
/** More would be no help in a choice. */
const MAX_FOUND = 5;
const TIMEOUT_MS = 10_000;
const COORDINATES = /^-?\d+\.\d+,-?\d+\.\d+$/;

const Answer = z.object({
  status: z.string(),
  error_message: z.string().optional(),
  results: z
    .array(
      z.object({
        formatted_address: z.string(),
        place_id: z.string(),
        partial_match: z.boolean().optional(),
        address_components: z.array(
          z.object({
            long_name: z.string(),
            short_name: z.string().default(""),
            types: z.array(z.string()),
          }),
        ),
        geometry: z.object({
          location: z.object({
            lat: z.number().min(-90).max(90),
            lng: z.number().min(-180).max(180),
          }),
        }),
      }),
    )
    .default([]),
});
type Found = z.infer<typeof Answer>["results"][number];

/** What Google answers instead of results, and the code that the website explains. */
const errorCodes: Record<string, string> = {
  REQUEST_DENIED: "refused",
  OVER_DAILY_LIMIT: "quota",
  OVER_QUERY_LIMIT: "quota",
};

export interface GeocoderOptions {
  apiKey: string;
  /** Whether the coordinates may be stored, which goes beyond the terms of Google. */
  keepCoordinates: boolean;
  logger: Logger;
  /** Replaces the address of Google. Only for tests. */
  endpoint?: string;
}

export type Geocoder = (query: string, signal?: AbortSignal) => Promise<AddressResult>;

/**
 * Creates the only function that asks Google, for an address or for coordinates such as
 * "50.5,11.25". Each call can cost money and tells Google the query, so it runs only when somebody
 * looks up an address, and once for each address of a place or an organiser with a UID.
 */
export function createGeocoder({
  apiKey,
  keepCoordinates,
  logger,
  endpoint = ENDPOINT,
}: GeocoderOptions): Geocoder {
  return async function geocode(query, signal) {
    let answer;
    try {
      const body: unknown = await got(endpoint, {
        searchParams: {
          ...(COORDINATES.test(query) ? { latlng: query } : { address: query }),
          language: "de",
          region: "de",
          key: apiKey,
        },
        timeout: { request: TIMEOUT_MS },
        retry: { limit: 0 },
        followRedirect: false,
        ...(signal && { signal }),
      }).json();
      answer = Answer.parse(body);
    } catch (error) {
      // The error itself holds the address with the key, so it must not be logged.
      const code = error instanceof Error && "code" in error ? String(error.code) : "no-json";
      logger.warn({ code }, "address lookup failed");
      return { ok: false, error: `network: Google could not be asked (${code})` };
    }
    const { status, results } = answer;
    if (status === "OK" || status === "ZERO_RESULTS") {
      return {
        ok: true,
        found: results.slice(0, MAX_FOUND).map((each) => toFound(each, query, keepCoordinates)),
      };
    }
    const reason = answer.error_message?.replaceAll(apiKey, "…");
    logger.warn({ status, reason }, "address lookup refused");
    return { ok: false, error: `${errorCodes[status] ?? "unexpected"}: Google answered ${status}` };
  };
}

function toFound(found: Found, query: string, keepCoordinates: boolean): FoundAddress {
  const find = (type: string) => found.address_components.find(({ types }) => types.includes(type));
  const [street, number] = [find("route")?.long_name, find("street_number")?.long_name];
  const { lat, lng } = found.geometry.location;
  const search = new URLSearchParams({ api: "1", query, query_place_id: found.place_id });
  const mapUrl = `https://www.google.com/maps/search/?${search.toString()}`;
  return {
    label: found.formatted_address,
    street: street === undefined ? null : number === undefined ? street : `${street} ${number}`,
    city: (find("locality") ?? find("postal_town"))?.long_name ?? null,
    country: find("country")?.short_name || null,
    position: keepCoordinates ? { latitude: lat, longitude: lng } : null,
    googlePlaceId: found.place_id,
    mapUrl,
    isPartial: found.partial_match ?? false,
  };
}
