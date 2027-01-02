import { once } from "node:events";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { pino } from "pino";
import { afterAll, beforeAll, expect, test } from "vitest";

import { createGeocoder, type GeocoderOptions } from "./geocoder.ts";

const apiKey = "secret-key";
let server: Server;
let answer: { status: number; body: string };
let asked: URL;
let logged: string;

beforeAll(async () => {
  server = createServer((request, response) => {
    asked = new URL(request.url!, "http://localhost");
    response.writeHead(answer.status).end(answer.body);
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
});
afterAll(() => server.close());

const ask = (
  body: unknown,
  options: Partial<GeocoderOptions> = {},
  status = 200,
  query = "Markt 1, Oldtown",
) => {
  answer = { status, body: typeof body === "string" ? body : JSON.stringify(body) };
  logged = "";
  const logger = pino({}, { write: (line: string) => void (logged += line) });
  const { port } = server.address() as AddressInfo;
  const endpoint = `http://127.0.0.1:${port}/`;
  return createGeocoder({ apiKey, keepCoordinates: true, logger, endpoint, ...options })(query);
};
const result = {
  formatted_address: "Markt 1, 12345 Oldtown, Land",
  place_id: "ChIJ-1",
  address_components: [
    { long_name: "1", types: ["street_number"] },
    { long_name: "Markt", types: ["route"] },
    { long_name: "Oldtown", types: ["locality", "political"] },
    { long_name: "Deutschland", short_name: "DE", types: ["country", "political"] },
  ],
  geometry: { location: { lat: 50.5, lng: 11.25 }, location_type: "ROOFTOP" },
};
const mapUrl =
  "https://www.google.com/maps/search/?api=1&query=Markt+1%2C+Oldtown&query_place_id=ChIJ-1";

test("an address is found with street, coordinates and map", async () => {
  expect(await ask({ status: "OK", results: [result] })).toEqual({
    ok: true,
    found: [
      {
        label: "Markt 1, 12345 Oldtown, Land",
        street: "Markt 1",
        city: "Oldtown",
        country: "DE",
        position: { latitude: 50.5, longitude: 11.25 },
        googlePlaceId: "ChIJ-1",
        mapUrl,
        isPartial: false,
      },
    ],
  });
  expect(Object.fromEntries(asked.searchParams)).toEqual({
    address: "Markt 1, Oldtown",
    language: "de",
    region: "de",
    key: apiKey,
  });
});

test("coordinates are asked for as such, and a town can be missing", async () => {
  const nowhere = { ...result, address_components: [] };
  const answer = await ask({ status: "OK", results: [nowhere] }, {}, 200, "50.5,-11.25");
  expect(answer).toMatchObject({ found: [{ street: null, city: null, country: null }] });
  expect(asked.searchParams.get("latlng")).toBe("50.5,-11.25");
  expect(asked.searchParams.has("address")).toBe(false);
});

test("the coordinates do not leave the worker if they may not be kept", async () => {
  const answer = await ask({ status: "OK", results: [result] }, { keepCoordinates: false });
  expect(answer).toMatchObject({ found: [{ position: null, googlePlaceId: "ChIJ-1", mapUrl }] });
  expect(JSON.stringify(answer)).not.toContain("50.5");
});

test("streets without a number, towns and uncertain results", async () => {
  const [number, street, town] = result.address_components;
  const answer = await ask({
    status: "OK",
    results: [
      { ...result, address_components: [street, town], partial_match: true },
      { ...result, address_components: [number, town] },
    ],
  });
  expect(answer).toMatchObject({
    found: [
      { street: "Markt", isPartial: true },
      { street: null, isPartial: false },
    ],
  });
});

test("at most five results are offered, and none is no error", async () => {
  const many = await ask({ status: "OK", results: Array(8).fill(result) });
  expect(many.ok && many.found).toHaveLength(5);
  expect(await ask({ status: "ZERO_RESULTS", results: [] })).toEqual({ ok: true, found: [] });
});

test.each([
  ["REQUEST_DENIED", "refused"],
  ["OVER_QUERY_LIMIT", "quota"],
  ["OVER_DAILY_LIMIT", "quota"],
  ["UNKNOWN_ERROR", "unexpected"],
])("%s is the error %s, and the key is not logged", async (status, code) => {
  const answer = await ask({ status, error_message: `The key ${apiKey} is wrong`, results: [] });
  expect(answer).toEqual({ ok: false, error: `${code}: Google answered ${status}` });
  expect(logged).toContain(status);
  expect(logged).not.toContain(apiKey);
});

test.each([
  ["a server error", "{}", 500],
  ["no JSON", "<html>", 200],
  ["another format", "{}", 200],
  ["a redirect", "", 302],
])("%s is an error without the key", async (_name, body, status) => {
  const answer = await ask(body, {}, status);
  expect(answer).toMatchObject({ ok: false, error: expect.stringMatching(/^network: /) as string });
  expect(logged + JSON.stringify(answer)).not.toContain(apiKey);
});
