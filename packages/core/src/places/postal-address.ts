import { locationKey } from "./find-place.ts";

/** What an address says for certain. Anything else is `null`. */
export interface PostalAddress {
  /** Street and number. */
  street: string | null;
  /** Only if a postcode or the country is in front of or behind it. */
  city: string | null;
  /** As in ISO 3166, such as `DE`. */
  country: string | null;
  /** All parts except the country, as they are written. */
  parts: string[];
}

/** Used in front of postcodes. */
const COUNTRY_PREFIXES: Readonly<Record<string, string>> = {
  D: "DE",
  DE: "DE",
  A: "AT",
  AT: "AT",
  CH: "CH",
};

/** What `Intl` knows as regions, but what is not a country. */
const NO_COUNTRIES = new Set(["EU", "EZ", "UN", "XA", "XB", "ZZ"]);

const germanNames = new Intl.DisplayNames("de", { type: "region", fallback: "none" });
const englishNames = new Intl.DisplayNames("en", { type: "region", fallback: "none" });

let codes: Map<string, string> | undefined;

/** All countries by their German and English names, as `locationKey` writes them. */
function countryCodes(): Map<string, string> {
  if (codes) return codes;
  codes = new Map([
    ["usa", "US"],
    ["uk", "GB"],
  ]);
  const letters = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
  for (const code of letters.flatMap((first) => letters.map((second) => first + second))) {
    // Codes of the past, such as DD, stand for a country of today.
    if (NO_COUNTRIES.has(code) || new Intl.Locale(`und-${code}`).region !== code) continue;
    for (const names of [germanNames, englishNames]) {
      const name = names.of(code);
      if (name !== undefined) codes.set(locationKey(name), code);
    }
  }
  return codes;
}

/** The code of a country from its German or English name, or `null`. */
export const countryCode = (name: string): string | null =>
  countryCodes().get(locationKey(name)) ?? null;

/** The German name of a country, or `null` if the code is unknown. */
export const countryName = (code: string): string | null =>
  /^[A-Z]{2}$/.test(code) && !NO_COUNTRIES.has(code) ? (germanNames.of(code) ?? null) : null;

const MAX_LENGTH = 500;
/** With five digits also in the middle of a text, where four could be a house number. */
const POSTCODE_AND_CITY = /^(?:([A-Z]{1,2})[- ])?\d{4,5}\s+(\p{L}[^\d]*)$/u;
const STREET_AND_CITY = /^(\S.*?)\s+(?:([A-Z]{1,2})-)?\d{5}\s+(\p{L}[^\d]*)$/u;

/**
 * Reads an address as it is usual in German-speaking countries: "Markt 1, 12345 Oldtown, Country".
 * Does not guess: what is written in another way is left to people or to an address lookup.
 */
export function readPostalAddress(text: string): PostalAddress {
  const parts = text
    .slice(0, MAX_LENGTH)
    .split(/[,;\n]/)
    .map((part) => part.replace(/\s+/gu, " ").trim())
    .filter((part) => part !== "");
  const named = parts.length > 1 ? countryCode(parts.at(-1)!) : null;
  if (named !== null) parts.pop();

  for (const [index, part] of parts.entries()) {
    const own = POSTCODE_AND_CITY.exec(part);
    const joined = own ? null : STREET_AND_CITY.exec(part);
    const [prefix, city] = own ? [own[1], own[2]] : [joined?.[2], joined?.[3]];
    if (city === undefined) continue;
    const before = joined ? joined[1]! : parts[index - 1];
    return {
      street: before !== undefined && isStreet(before) ? before : null,
      city: city.trim(),
      country: named ?? (prefix === undefined ? null : (COUNTRY_PREFIXES[prefix] ?? null)),
      parts,
    };
  }
  return { street: parts.find(isStreet) ?? null, city: null, country: named, parts };
}

/** Whether it is a name with a number: "Markt 1", "Ring 12 a". */
const isStreet = (part: string) => /^\p{L}.*\s\d+(?:\s?[-–/]\s?\d+)*\s?\p{L}?$/u.test(part);
