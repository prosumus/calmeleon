import {
  findDuplicates,
  type Decision,
  type PossibleDuplicate,
  type SimilarPair,
} from "../duplicates/find-duplicates.ts";
import type { SourceEvent } from "../events/source-event.ts";
import { expandSeries, type SeriesWindow } from "../series/expand-series.ts";
import { createRuleEngine, type RuleFailure, type RuleRef } from "../rules/engine.ts";
import type { Position } from "../places/address.ts";
import type { PlaceFinder } from "../places/find-place.ts";
import type { RuleSet } from "../rules/rule-set.ts";
import { mergeItems, type DerivedEvent } from "./merge.ts";
import { toCandidate, toItems } from "./series-items.ts";

export interface PipelineSource {
  slug: string;
  /** In a merged event, the source with the higher number wins. */
  priority: number;
  timeZone: string;
  /** Path of the unit for events that no rule assigns. */
  defaultUnit: string | null;
  /** ID of the place for events that name none. */
  defaultPlace: string | null;
  /** Whether publishing its events is allowed. */
  publishable: boolean;
}

export interface PipelineEvent {
  /** ID of the stored source event. */
  id: string;
  /** `slug` of its source. */
  source: string;
  event: SourceEvent;
}

export interface PipelineInput {
  sources: readonly PipelineSource[];
  /** All events that are present in their sources. */
  events: readonly PipelineEvent[];
  /** Paths of all units. */
  units: Iterable<string>;
  findPlace: PlaceFinder;
  /** Places and units that admins linked to the UIDs of feeds: IDs of places, paths of units. */
  links?: { places: ReadonlyMap<string, string>; units: ReadonlyMap<string, string> };
  /** IDs of the places that `venueIds` finds precise enough to compare events by them. */
  venueIds: ReadonlySet<string>;
  ruleSet: RuleSet;
  decisions: readonly Decision[];
  /** What the language model finds similar. It only adds to the possible duplicates. */
  similar?: readonly SimilarPair[];
  /** Within it, series are compared date by date. See `occurrenceWindow`. */
  window: SeriesWindow;
}

export interface PipelineResult {
  events: DerivedEvent[];
  possibleDuplicates: PossibleDuplicate[];
  /** Source events that a filter rule removed. */
  dropped: { sourceEventId: string; rule: RuleRef }[];
  /** Rules that could not be used for an event. */
  failures: ({ sourceEventId: string } & RuleFailure)[];
}

/** The centre of a town or the address of the organiser is not where an event takes place. */
function exactPosition({ position }: SourceEvent): Position | null {
  if (!position || (position.accuracy !== null && position.accuracy !== "EXACT")) return null;
  return { latitude: position.latitude, longitude: position.longitude };
}

/**
 * Makes the events to publish out of everything that is stored: applies the rules, finds
 * duplicates and merges them. Saves nothing, so a preview can use it too. The order of the sources
 * and events makes no difference.
 */
export function runPipeline(input: PipelineInput): PipelineResult {
  const { ruleSet, decisions, window } = input;
  const sources = new Map(input.sources.map((source) => [source.slug, source]));
  const engine = createRuleEngine(ruleSet, {
    units: input.units,
    defaultUnits: new Map(
      input.sources.flatMap(({ slug, defaultUnit }) => (defaultUnit ? [[slug, defaultUnit]] : [])),
    ),
    ...(input.links && { linkedUnits: input.links.units }),
  });

  const ruled = input.events.map((stored) => {
    const source = sources.get(stored.source);
    if (!source) throw new Error(`The source of the event ${stored.id} is missing`);
    const outcome = engine.apply({ event: stored.event, source: stored.source });
    const { location, locationDetails } = outcome.event;
    const linked = input.links?.places.get(locationDetails.uid ?? "");
    return {
      input: stored,
      source,
      outcome,
      placeId: linked ?? input.findPlace(location, source.defaultPlace, locationDetails).placeId,
      namesPlace: [location, locationDetails.shortName, locationDetails.address, linked].some(
        Boolean,
      ),
      // If a rule moved the event, the coordinates are those of somewhere else.
      position: location === stored.event.location ? exactPosition(stored.event) : null,
    };
  });

  const items = new Map(toItems(ruled).map((item) => [item.main.input.id, item]));
  const { groups, possible } = findDuplicates(
    Array.from(items.values(), (item) =>
      toCandidate(item, input.venueIds, (event) => expandSeries(event, window)),
    ),
    ruleSet.duplicates ?? [],
    decisions,
    input.similar,
  );
  return {
    events: groups.map((group) => mergeItems(group.map(({ id }) => items.get(id)!))),
    possibleDuplicates: possible,
    dropped: ruled.flatMap(({ input: { id }, outcome: { droppedBy } }) =>
      droppedBy ? [{ sourceEventId: id, rule: droppedBy }] : [],
    ),
    failures: ruled.flatMap(({ input: { id }, outcome }) =>
      outcome.failures.map((failure) => ({ sourceEventId: id, ...failure })),
    ),
  };
}
