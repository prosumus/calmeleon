import { expect, test } from "vitest";

import { sourceEvent } from "../../test/source-event.ts";
import type { SourceEvent } from "../events/source-event.ts";
import { collectFeedRecords } from "./collect.ts";

const delivered = (source: string, uid: string, changes: Partial<SourceEvent>) => ({
  source,
  event: sourceEvent({ uid, ...changes }),
});
const on = (startsOn: string): SourceEvent["time"] => ({
  allDay: true,
  startsOn,
  endsOn: Temporal.PlainDate.from(startsOn).add({ days: 1 }).toString(),
});
const details = { shortName: null, uid: null, email: null, phone: null, url: null };
const placeDetails = { shortName: null, uid: null, address: null };

test("keeps everything that is known about a place and its organisers", () => {
  const event = delivered("a", "1", {
    location: "Town hall",
    locationDetails: { shortName: "TH", uid: "p1", address: "Market 1" },
    position: { latitude: 50, longitude: 11, accuracy: "EXACT" },
    organizer: { name: "Music school", address: "mailto:music@example.org" },
    organizerDetails: {
      ...details,
      shortName: "MS",
      uid: "o1",
      phone: "123",
      url: "https://example.org",
    },
    properties: { "X-ORGANIZER-ADDRESS": ["Weg 4\nOldtown"] },
    coOrganizers: [
      { name: "Choir", ...details, uid: "o2", email: "choir@example.org" },
      { name: "Without UID", ...details },
    ],
  });
  expect(collectFeedRecords([event], new Map())).toEqual({
    places: [
      {
        uid: "p1",
        name: "Town hall",
        shortName: "TH",
        address: "Market 1",
        latitude: 50,
        longitude: 11,
        accuracy: "EXACT",
      },
    ],
    organizers: [
      {
        uid: "o1",
        name: "Music school",
        shortName: "MS",
        email: "music@example.org",
        phone: "123",
        url: "https://example.org",
        address: "Weg 4\nOldtown",
        latitude: null,
        longitude: null,
      },
      {
        uid: "o2",
        name: "Choir",
        shortName: null,
        email: "choir@example.org",
        phone: null,
        url: null,
        address: null,
        latitude: null,
        longitude: null,
      },
    ],
  });
});

test("without a UID nothing is recorded, nor with one that is too long", () => {
  const locationDetails = { ...placeDetails, uid: "x".repeat(501) };
  const events = [
    delivered("a", "1", { location: "Hall", organizer: { name: "Choir", address: null } }),
    delivered("a", "2", { locationDetails }),
  ];
  expect(collectFeedRecords(events, new Map())).toEqual({ places: [], organizers: [] });
});

test("coordinates of the organiser belong to the organiser", () => {
  const event = delivered("a", "1", {
    locationDetails: { ...placeDetails, uid: "p" },
    organizerDetails: { ...details, uid: "o" },
    position: { latitude: 50, longitude: 11, accuracy: "ORGANIZER" },
  });
  expect(collectFeedRecords([event], new Map())).toMatchObject({
    places: [{ latitude: null, longitude: null, accuracy: null }],
    organizers: [{ latitude: 50, longitude: 11 }],
  });
});

test("higher sources come first, then later events; gaps are filled, in any order", () => {
  const place = (shortName: string | null, address: string | null) => ({
    locationDetails: { uid: "p", shortName, address },
  });
  const events = [
    delivered("low", "1", {
      ...place("Low", "Low 1"),
      time: on("2027-09-01"),
      position: { latitude: 1, longitude: 1, accuracy: "CITY" },
    }),
    delivered("high", "2", { ...place("Old", null), location: "Hall", time: on("2027-01-01") }),
    delivered("high", "3", {
      ...place("New", null),
      time: on("2027-02-01"),
      position: { latitude: 2, longitude: 2, accuracy: null },
    }),
  ];
  const expected = {
    places: [
      {
        uid: "p",
        name: "Hall",
        shortName: "New",
        address: "Low 1",
        latitude: 2,
        longitude: 2,
        accuracy: null,
      },
    ],
  };
  const priorities = new Map([["high", 1]]);
  expect(collectFeedRecords(events, priorities)).toMatchObject(expected);
  expect(collectFeedRecords(events.toReversed(), priorities)).toMatchObject(expected);
});
