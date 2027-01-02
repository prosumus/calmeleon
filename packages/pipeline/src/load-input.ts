import {
  createPlaceFinder,
  venueIds,
  type SimilarPair,
  occurrenceWindow,
  unitPaths,
  type PipelineInput,
  type RuleSet,
} from "@calmeleon/core";
import type { FeedOrganizer, FeedPlace, Repositories, StoredSourceEvent } from "@calmeleon/db";

/** What an installation without an active rule set uses: every event is published as it is. */
const NO_RULES: RuleSet = { version: 1 };

/** Everything the pipeline needs except the rules. One load serves several rule sets. */
export interface StoredInput extends Omit<PipelineInput, "ruleSet"> {
  activeRuleSet: RuleSet;
  /** ID of each unit, by its path. */
  unitIds: ReadonlyMap<string, string>;
  /** IDs of all places. */
  placeIds: ReadonlySet<string>;
  /** What was known so far about the places and organisers with a UID. */
  knownFeedRecords: { places: FeedPlace[]; organizers: FeedOrganizer[] };
  /** The events behind `events`, with what is known about them. */
  stored: StoredSourceEvent[];
}

export async function loadInput(repositories: Repositories, now: Date): Promise<StoredInput> {
  const present = await repositories.sourceEvents.listPresent();
  const sources = await repositories.sources.list();
  const unitIds = unitPaths(await repositories.orgUnits.list());
  const places = await repositories.places.list();
  const placeDecisions = await repositories.placeDecisions.list();
  const feedPlaces = await repositories.feedPlaces.list();
  const feedOrganizers = await repositories.feedOrganizers.list();
  const decisions = await repositories.matchDecisions.list();
  const active = await repositories.ruleSets.getActive();

  const paths = new Map(Array.from(unitIds, ([path, id]) => [id, path]));
  const slugs = new Map(sources.map(({ id, slug }) => [id, slug]));
  // A source can be deleted between the two queries; its events are then gone as well.
  const stored = present.filter(({ sourceId }) => slugs.has(sourceId));
  return {
    activeRuleSet: active?.document ?? NO_RULES,
    unitIds,
    placeIds: new Set(places.map(({ id }) => id)),
    findPlace: createPlaceFinder(places, placeDecisions),
    venueIds: venueIds(places),
    links: {
      places: new Map(
        feedPlaces.flatMap(({ uid, placeId }) => (placeId === null ? [] : [[uid, placeId]])),
      ),
      units: new Map(
        feedOrganizers.flatMap(({ uid, unitId }) => {
          const path = unitId === null ? undefined : paths.get(unitId);
          return path === undefined ? [] : [[uid, path]];
        }),
      ),
    },
    knownFeedRecords: { places: feedPlaces, organizers: feedOrganizers },
    stored,
    // A list, because several runs read it.
    units: [...unitIds.keys()],
    sources: sources.map(
      ({ slug, priority, timeZone, defaultUnitId, defaultPlaceId, publishPermission }) => ({
        slug,
        priority,
        timeZone,
        defaultUnit: defaultUnitId === null ? null : (paths.get(defaultUnitId) ?? null),
        defaultPlace: defaultPlaceId,
        publishable: publishPermission !== null,
      }),
    ),
    events: stored.map(({ id, sourceId, event }) => ({ id, source: slugs.get(sourceId)!, event })),
    decisions: decisions.map(({ firstId, secondId, verdict, updatedAt }) => ({
      firstId,
      secondId,
      verdict,
      decidedAt: updatedAt.toISOString(),
    })),
    similar: await loadSimilar(repositories, stored),
    window: occurrenceWindow(now.toISOString()),
  };
}

/** The pairs of published events that the language model finds similar, as source events. */
async function loadSimilar(
  { suggestions, suggestionSettings }: Repositories,
  stored: readonly StoredSourceEvent[],
): Promise<SimilarPair[]> {
  if (!(await suggestionSettings.get("duplicate")).isEnabled) return [];
  // One source event stands for all that were merged. It has to be the same one in every run.
  const main = new Map<string, string>();
  for (const { id, eventId, event } of stored) {
    if (!eventId || event.recurrenceId !== null) continue;
    const known = main.get(eventId);
    if (known === undefined || id < known) main.set(eventId, id);
  }
  return (await suggestions.listOpen("duplicate")).flatMap(({ eventId, value }) => {
    const [firstId, secondId] = [main.get(eventId), main.get(value)];
    return firstId && secondId ? [{ firstId, secondId }] : [];
  });
}
