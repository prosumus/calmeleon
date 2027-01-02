import {
  collectFeedRecords,
  createPlacePlanner,
  type Existing,
  type FeedOrganizerData,
  type FeedSite,
  type PlannedPlace,
  planUnit,
} from "@calmeleon/core";
import {
  type OrgUnit,
  type Place,
  type PlaceInput,
  type Repositories,
  toWebAddress,
} from "@calmeleon/db";
import slugify from "@sindresorhus/slugify";

import type { StoredInput } from "./load-input.ts";

type Contact = Pick<Place, "email" | "phone" | "website">;
type Link = "matched" | "created";

/** Short names are part of addresses, so they stay short. */
const MAX_SLUG = 60;
/** What the forms accept. */
const MAX_ADDRESS = 200;

/** The contact data of an organiser, as places and units have it. Only for the administration. */
export const contactOf = ({
  email,
  phone,
  url,
}: Pick<FeedOrganizerData, "email" | "phone" | "url">): Contact => ({
  email,
  phone,
  website: toWebAddress(url),
});

/** An address in one line, as the forms have it. */
function addressLine(address: string | null): string | null {
  const line = address?.split(/\s*\n\s*/).join(", ") ?? null;
  return line !== null && line.length <= MAX_ADDRESS ? line : null;
}

/**
 * Finds the managed place of each place from a feed, and the unit and the place of each organiser,
 * or makes new ones. Each of them once: what is linked, or was decided by an admin, is left alone.
 * Takes only what public events say, because everybody can see places and units.
 *
 * Returns whether something has changed.
 */
export async function createFromFeeds(
  repositories: Repositories,
  { events, sources }: Pick<StoredInput, "events" | "sources">,
): Promise<boolean> {
  const { feedPlaces, feedOrganizers } = repositories;
  const places = new Map((await feedPlaces.list()).map((each) => [each.uid, each]));
  const organizers = new Map((await feedOrganizers.list()).map((each) => [each.uid, each]));
  const isSettled =
    [...places.values()].every(({ placeLink, placeId }) => placeLink ?? placeId) &&
    [...organizers.values()].every(
      ({ placeLink, placeId, unitLink, unitId }) => (placeLink ?? placeId) && (unitLink ?? unitId),
    );
  if (isSettled) return false;

  await repositories.places.lock();
  const found = collectFeedRecords(
    events.filter(({ event }) => event.visibility === "public"),
    new Map(sources.map(({ slug, priority }) => [slug, priority])),
  );
  const placer = await createPlacer(repositories);
  const units = await createUnitMaker(repositories);

  for (const data of found.places) {
    const record = places.get(data.uid);
    if (!record || record.placeLink || record.placeId) continue;
    const link = await placer.place({ ...data, isPlace: true }, data.uid, NO_CONTACT);
    if (link) await feedPlaces.link(record.id, link);
  }
  for (const data of found.organizers) {
    const record = organizers.get(data.uid);
    if (!record) continue;
    if (!record.unitLink && !record.unitId) {
      const link = await units.unitOf(data);
      if (link) await feedOrganizers.link(record.id, link);
    }
    if (!record.placeLink && !record.placeId && (data.address !== null || data.latitude !== null)) {
      const name = data.name?.includes("@") ? null : data.name;
      const site = { ...data, name, accuracy: null, isPlace: false };
      const link = await placer.place(site, data.uid, contactOf(data));
      if (link) await feedOrganizers.link(record.id, link);
    }
  }
  await repositories.addressQueries.request([...placer.queries]);
  return placer.hasLinked() || units.hasLinked();
}

const NO_CONTACT: Contact = { email: null, phone: null, website: null };

async function createPlacer({
  places,
  feedPlaces,
  feedOrganizers,
  addressQueries,
  auditLog,
}: Repositories) {
  const answers = await addressQueries.listAnswers();
  const made = [...(await feedPlaces.list()), ...(await feedOrganizers.list())];
  const fromFeeds = new Set(
    made.flatMap(({ placeId, placeLink }) => (placeLink === "created" ? [placeId] : [])),
  );
  const tree: PlannedPlace[] = (await places.list()).map((place) => ({
    ...place,
    isFromFeed: fromFeeds.has(place.id),
  }));
  let plan = createPlacePlanner(tree, answers);
  const queries = new Set<string>();
  let hasLinked = false;

  const create = async (
    input: Partial<PlaceInput> & Pick<PlaceInput, "kind" | "name">,
    uid: string,
  ) => {
    const place = await places.create({
      ...{ parentId: null, aliases: [], address: null, mapUrl: null },
      ...{ latitude: null, longitude: null },
      ...input,
    });
    await auditLog.record({
      actorId: null,
      action: "place.created",
      targetType: "Place",
      targetId: place.id,
      details: { name: place.name, kind: place.kind, uid },
    });
    tree.push({ ...place, isFromFeed: true });
    return place.id;
  };
  const ensure = async (
    wanted: Existing,
    kind: "country" | "city",
    parentId: string | null,
    uid: string,
  ) => ("id" in wanted ? wanted.id : create({ kind, parentId, name: wanted.name }, uid));

  return {
    queries,
    hasLinked: () => hasLinked,
    async place(
      site: FeedSite,
      uid: string,
      contact: Contact,
    ): Promise<{ placeId: string; placeLink: Link } | null> {
      const planned = plan(site);
      if (planned.kind === "open") {
        if (planned.query !== null) queries.add(planned.query);
        return null;
      }
      hasLinked = true;
      if (planned.kind === "link") return { placeId: planned.placeId, placeLink: "matched" };
      const countryId = await ensure(planned.country, "country", null, uid);
      const cityId = await ensure(planned.city, "city", countryId, uid);
      const { building } = planned;
      const placeId = building
        ? await create({ kind: "building", parentId: cityId, ...building, ...contact }, uid)
        : cityId;
      plan = createPlacePlanner(tree, answers);
      return { placeId, placeLink: "created" };
    },
  };
}

async function createUnitMaker({ orgUnits, auditLog }: Repositories) {
  const units: OrgUnit[] = await orgUnits.list();
  let hasLinked = false;

  /** A short name that no organisation has. */
  const slugFor = (name: string) => {
    const taken = new Set(units.flatMap(({ slug, parentId }) => (parentId === null ? [slug] : [])));
    const base = slugify(name).slice(0, MAX_SLUG).replace(/-+$/, "") || "organisation";
    for (let number = 1; ; number++) {
      const slug = number === 1 ? base : `${base}-${number}`;
      if (!taken.has(slug)) return slug;
    }
  };

  return {
    hasLinked: () => hasLinked,
    async unitOf(data: FeedOrganizerData): Promise<{ unitId: string; unitLink: Link } | null> {
      const planned = planUnit(data, units);
      if (planned.kind === "open") return null;
      hasLinked = true;
      if (planned.kind === "link") return { unitId: planned.unitId, unitLink: "matched" };
      // At the top, where nobody has inherited rights on it.
      const unit = await orgUnits.create({
        name: planned.name,
        slug: slugFor(planned.name),
        parentId: null,
        address: addressLine(data.address),
        latitude: data.latitude,
        longitude: data.longitude,
        ...contactOf(data),
      });
      units.push(unit);
      await auditLog.record({
        actorId: null,
        action: "unit.created",
        targetType: "OrgUnit",
        targetId: unit.id,
        details: { name: unit.name, slug: unit.slug, uid: data.uid },
      });
      return { unitId: unit.id, unitLink: "created" };
    },
  };
}
