import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

import {
  applyCorrections,
  assignEventIds,
  runPipeline,
  withSeriesCorrections,
  type Correction,
  type CorrectionContext,
  type PipelineResult,
  type RuleFailure,
} from "@calmeleon/core";
import type {
  Database,
  EventLink,
  PublishedEvent,
  PublishedEventInput,
  Repositories,
} from "@calmeleon/db";

import { createFromFeeds } from "./create-from-feeds.ts";
import { toColumns, toUncorrected } from "./event-row.ts";
import { loadInput, type StoredInput } from "./load-input.ts";
import { updateFeedRecords } from "./update-feed-records.ts";
import { updateOccurrences } from "./update-occurrences.ts";

/** Events whose occurrences are written at once. */
const OCCURRENCE_BATCH = 500;

export interface PublishSummary {
  /** IDs of events that are new or were withdrawn before. Changed occurrences count as events. */
  added: string[];
  changed: string[];
  /** IDs of events that have no source event any more. */
  withdrawn: string[];
  /** Pairs that wait for an editor. */
  possibleDuplicates: number;
  /** Rules that could not be used for some events. */
  failures: { section: string; rule: string; code: RuleFailure["code"]; events: number }[];
}

/**
 * Builds the published events from everything that is stored, with the active rule set. Saves
 * what differs from the last time, or nothing if it fails. Running it again changes nothing.
 */
export function publishEvents(database: Database, now: Date): Promise<PublishSummary> {
  return database.transaction((repositories) => publishWithin(repositories, now));
}

/** As `publishEvents`, as part of a transaction that also changes something else. */
export async function publishWithin(
  repositories: Repositories,
  now: Date,
): Promise<PublishSummary> {
  await repositories.events.lock();
  let input = await loadInput(repositories, now);
  await updateFeedRecords(repositories, input);
  if (await createFromFeeds(repositories, input)) input = await loadInput(repositories, now);
  const result = runPipeline({ ...input, ruleSet: input.activeRuleSet });
  const all = await repositories.events.listAll();
  const { wanted, links } = planEvents(
    all,
    await repositories.sourceEvents.listLinks(),
    Map.groupBy(await repositories.eventCorrections.list(), ({ eventId }) => eventId),
    input,
    result,
  );

  const existing = new Map(all.map((event) => [event.id, event]));
  const created: PublishedEventInput[] = [];
  const summary: PublishSummary = {
    added: [],
    changed: [],
    withdrawn: [],
    possibleDuplicates: result.possibleDuplicates.length,
    failures: countFailures(result.failures),
  };
  // In the order of their IDs, like everybody who locks several events.
  for (const event of wanted.toSorted((a, b) => (a.id < b.id ? -1 : 1))) {
    const before = existing.get(event.id);
    if (!before) {
      created.push(event);
      summary.added.push(event.id);
      continue;
    }
    existing.delete(event.id);
    const changes = differences(before, event);
    if (Object.keys(changes).length === 0) continue;
    await repositories.events.update(event.id, changes);
    (before.withdrawnAt ? summary.added : summary.changed).push(event.id);
  }
  // A series has to exist before its changed occurrences.
  await repositories.events.createAll(
    created.toSorted((a, b) => Number(a.seriesId !== null) - Number(b.seriesId !== null)),
  );

  for (const { id, withdrawnAt } of existing.values()) {
    if (!withdrawnAt) summary.withdrawn.push(id);
  }
  await repositories.events.withdraw(summary.withdrawn, now);
  await repositories.sourceEvents.assign(links);
  await repositories.possibleDuplicates.replaceAll(result.possibleDuplicates);
  await repositories.events.deleteForgotten();

  const affected = new Set([...summary.added, ...summary.changed, ...summary.withdrawn]);
  // A series leaves out the dates of its changed occurrences.
  for (const { id, seriesId } of [...wanted, ...all]) {
    if (seriesId && affected.has(id)) affected.add(seriesId);
  }
  const ids = [...affected].toSorted();
  for (let at = 0; at < ids.length; at += OCCURRENCE_BATCH) {
    await updateOccurrences(repositories, ids.slice(at, at + OCCURRENCE_BATCH), now);
  }
  return summary;
}

/**
 * Gives the derived events their IDs, applies the corrections stored under these IDs, and finds the
 * source events whose link has to change.
 */
function planEvents(
  existing: PublishedEvent[],
  storedLinks: EventLink[],
  corrections: ReadonlyMap<string, readonly Correction[]>,
  { stored, unitIds, placeIds, findPlace }: StoredInput,
  { events }: PipelineResult,
): { wanted: PublishedEventInput[]; links: EventLink[] } {
  const linked = new Map<string, string[]>();
  const currentLinks = new Map(storedLinks.map(({ id, eventId }) => [id, eventId]));
  for (const { id, eventId } of stored) {
    if (eventId) linked.set(eventId, [...(linked.get(eventId) ?? []), id]);
  }

  const mainEvents = existing.filter(({ seriesId }) => seriesId === null);
  const ids = assignEventIds(
    events,
    mainEvents.map(({ id, originId, createdAt }) => ({
      id,
      originId,
      createdAt,
      sourceEventIds: linked.get(id) ?? [],
    })),
  );
  const origins = new Map(mainEvents.map(({ id, originId }) => [id, originId]));
  const changeKey = (seriesId: string, recurrenceId: string) => `${seriesId} ${recurrenceId}`;
  const changeIds = new Map(
    existing.flatMap(({ id, seriesId, recurrenceId }) =>
      seriesId && recurrenceId ? [[changeKey(seriesId, recurrenceId), id]] : [],
    ),
  );

  const context: CorrectionContext = {
    unitIds: new Set(unitIds.values()),
    placeIds,
    findPlace: (text) => findPlace(text, null),
  };
  const wanted: PublishedEventInput[] = [];
  const wantedLinks = new Map<string, string>();
  const add = (event: PublishedEventInput, sourceEventIds: string[]) => {
    wanted.push(event);
    for (const sourceEventId of sourceEventIds) wantedLinks.set(sourceEventId, event.id);
  };
  events.forEach(({ changes, sourceEventIds, ...content }, index) => {
    const id = ids[index] ?? randomUUID();
    const main = toUncorrected(content, unitIds);
    const ofSeries = { values: main.values, corrections: corrections.get(id) ?? [] };
    add(
      {
        ...toColumns(applyCorrections(main, ofSeries.corrections, context), main),
        id,
        originId: origins.get(id) ?? sourceEventIds[0] ?? null,
        seriesId: null,
        recurrenceId: null,
        withdrawnAt: null,
      },
      sourceEventIds,
    );
    for (const { recurrenceId, sourceEventIds: changeSources, ...change } of changes) {
      const changeId = changeIds.get(changeKey(id, recurrenceId)) ?? randomUUID();
      const changed = toUncorrected(change, unitIds);
      const own = { values: changed.values, corrections: corrections.get(changeId) ?? [] };
      add(
        {
          ...toColumns(
            applyCorrections(changed, withSeriesCorrections(own, ofSeries), context),
            changed,
          ),
          id: changeId,
          originId: null,
          seriesId: id,
          recurrenceId,
          withdrawnAt: null,
        },
        changeSources,
      );
    }
  });

  const links = [...new Set([...currentLinks.keys(), ...wantedLinks.keys()])]
    .map((id) => ({ id, eventId: wantedLinks.get(id) ?? null }))
    .filter(({ id, eventId }) => eventId !== (currentLinks.get(id) ?? null));
  return { wanted, links };
}

/** The columns in which the stored event is not as it should be. */
function differences(before: PublishedEvent, wanted: PublishedEventInput) {
  return Object.fromEntries(
    Object.entries(wanted).filter(
      ([column, value]) => !isDeepStrictEqual(value, before[column as keyof PublishedEvent]),
    ),
  ) as Partial<PublishedEventInput>;
}

export function countFailures(failures: PipelineResult["failures"]): PublishSummary["failures"] {
  const counts = new Map<string, PublishSummary["failures"][number]>();
  for (const { rule, code } of failures) {
    const key = JSON.stringify([rule.section, rule.index, code]);
    const count = counts.get(key);
    if (count) count.events += 1;
    else counts.set(key, { section: rule.section, rule: rule.name, code, events: 1 });
  }
  return [...counts.values()];
}
