import {
  type Access,
  authorize,
  createPlaceFinder,
  locationKey,
  placeChains,
} from "@calmeleon/core";
import type { Database, StoredPlaceDecision } from "@calmeleon/db";
import { publishWithin } from "@calmeleon/pipeline";

import { NotFoundError } from "./errors.ts";

// The places are recognised in the texts of events. What is not certain waits here for an admin,
// whose decision counts for all events with this text.

const PLACE = { type: "Place" } as const;

/** A text that is not assigned to a place for certain, or only to a town. */
export interface OpenText {
  text: string;
  /** How many upcoming events have it. */
  events: number;
  /** Where these events are for now. */
  placeId: string | null;
  /** What the text probably means. */
  suggestion: string | null;
}

export interface PlaceTexts {
  /** The most frequent open texts. */
  open: OpenText[];
  /** How many there are altogether. */
  openCount: number;
  /** The latest first. */
  decisions: StoredPlaceDecision[];
}

export async function listPlaceTexts(
  database: Database,
  access: Access,
  now: Date,
  limit: number,
): Promise<PlaceTexts> {
  authorize(access, "update", PLACE);
  const [places, decisions, feedPlaces, texts] = await Promise.all([
    database.places.list(),
    database.placeDecisions.list(),
    database.feedPlaces.list(),
    database.events.listLocations(now),
  ]);
  const findPlace = createPlaceFinder(places, decisions);
  const chains = placeChains(places);
  const decided = new Set(decisions.map(({ text }) => text));
  // Their events got the place by its UID, whatever the text says.
  const linked = new Set(feedPlaces.map(({ placeId }) => placeId));
  const towns = new Map(
    places
      .filter(({ kind }) => kind === "city")
      .map(({ id, name, aliases }) => [id, new Set([name, ...aliases].map(locationKey))]),
  );

  const open = new Map<string, OpenText>();
  for (const { text, placeId, events } of texts) {
    const key = locationKey(text);
    if (key === "" || decided.has(key) || (placeId !== null && linked.has(placeId))) continue;
    const match = findPlace(text, null);
    // Without the place of their source, or with a place that is new, it can be certain.
    const suggestion = match.suggestion ?? (match.placeId === placeId ? null : match.placeId);
    // Other fields of the source, such as an address, can say it more precisely than the text.
    const isPrecise =
      placeId !== null && chains.get(placeId)?.some(({ id }) => id === match.placeId);
    const names = placeId === null ? undefined : towns.get(placeId);
    const isVague = placeId === null || (names !== undefined && !names.has(key));
    if (
      !isVague &&
      (suggestion === null || suggestion === placeId || (isPrecise && !match.suggestion))
    )
      continue;
    const known = open.get(key);
    if (known) known.events += events;
    else open.set(key, { text, events, placeId, suggestion });
  }
  const sorted = [...open.values()].toSorted((a, b) => b.events - a.events);
  return { open: sorted.slice(0, limit), openCount: sorted.length, decisions };
}

/** Decides what a text means from now on. Without `placeId` it means no place. */
export async function decidePlaceText(
  database: Database,
  access: Access,
  { text, placeId }: { text: string; placeId: string | null },
  now: Date,
): Promise<void> {
  authorize(access, "update", PLACE);
  await database.transaction(async (repositories) => {
    const { events, places, placeDecisions, auditLog } = repositories;
    await events.lock();
    if (placeId !== null && !(await places.get(placeId))) {
      throw new NotFoundError("The place does not exist");
    }
    const { id } = await placeDecisions.decide({
      text: locationKey(text),
      original: text,
      placeId,
      decidedById: access.userId,
    });
    await auditLog.record({
      actorId: access.userId,
      action: "place-text.decided",
      targetType: "PlaceDecision",
      targetId: id,
      details: { name: text, placeId },
    });
    await publishWithin(repositories, now);
  });
}

/** Takes a decision back, so that the text is recognised or listed again. */
export async function undoPlaceText(
  database: Database,
  access: Access,
  id: string,
  now: Date,
): Promise<void> {
  authorize(access, "update", PLACE);
  await database.transaction(async (repositories) => {
    const { events, placeDecisions, auditLog } = repositories;
    await events.lock();
    const decision = await placeDecisions.get(id);
    if (!decision) throw new NotFoundError("The decision does not exist");
    await placeDecisions.delete(id);
    await auditLog.record({
      actorId: access.userId,
      action: "place-text.undone",
      targetType: "PlaceDecision",
      targetId: id,
      details: { name: decision.original, placeId: decision.placeId },
    });
    await publishWithin(repositories, now);
  });
}
