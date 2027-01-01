import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

import {
  assignEventIds,
  runPipeline,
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

import { toColumns } from "./event-row.ts";
import { loadInput, type StoredInput } from "./load-input.ts";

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
  const input = await loadInput(repositories, now);
  const result = runPipeline({ ...input, ruleSet: input.activeRuleSet });
  const all = await repositories.events.listAll();
  const { wanted, links } = planEvents(
    all,
    await repositories.sourceEvents.listLinks(),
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
  for (const event of wanted) {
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
  await repositories.events.createAll(created);

  for (const { id, withdrawnAt } of existing.values()) {
    if (!withdrawnAt) summary.withdrawn.push(id);
  }
  await repositories.events.withdraw(summary.withdrawn, now);
  await repositories.sourceEvents.assign(links);
  await repositories.possibleDuplicates.replaceAll(result.possibleDuplicates);
  await repositories.events.deleteForgotten();
  return summary;
}

/** Gives the derived events their IDs and finds the source events whose link has to change. */
function planEvents(
  existing: PublishedEvent[],
  storedLinks: EventLink[],
  { stored, unitIds }: StoredInput,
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

  const wanted: PublishedEventInput[] = [];
  const wantedLinks = new Map<string, string>();
  const add = (event: PublishedEventInput, sourceEventIds: string[]) => {
    wanted.push(event);
    for (const sourceEventId of sourceEventIds) wantedLinks.set(sourceEventId, event.id);
  };
  events.forEach(({ changes, sourceEventIds, ...content }, index) => {
    const id = ids[index] ?? randomUUID();
    add(
      {
        ...toColumns(content, unitIds),
        id,
        originId: origins.get(id) ?? sourceEventIds[0] ?? null,
        seriesId: null,
        recurrenceId: null,
        withdrawnAt: null,
      },
      sourceEventIds,
    );
    for (const { recurrenceId, sourceEventIds: changeSources, ...change } of changes) {
      add(
        {
          ...toColumns(change, unitIds),
          id: changeIds.get(changeKey(id, recurrenceId)) ?? randomUUID(),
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

function countFailures(failures: PipelineResult["failures"]): PublishSummary["failures"] {
  const counts = new Map<string, PublishSummary["failures"][number]>();
  for (const { rule, code } of failures) {
    const key = JSON.stringify([rule.section, rule.index, code]);
    const count = counts.get(key);
    if (count) count.events += 1;
    else counts.set(key, { section: rule.section, rule: rule.name, code, events: 1 });
  }
  return [...counts.values()];
}
