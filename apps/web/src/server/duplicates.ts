import { type Access, type Action, authorize, isAllowed, type SourceEvent } from "@calmeleon/core";
import type { Database, MatchDecision, Repositories, StoredPossibleDuplicate } from "@calmeleon/db";
import { publishWithin } from "@calmeleon/pipeline";

import { NotFoundError } from "./errors.ts";

/** One of two events that are compared, as its source delivered it. */
export interface ComparedEvent {
  event: SourceEvent;
  sourceName: string;
  /** Unit of the published event it is part of. */
  unitId: string | null;
}

export type Compared<Row> = Row & { first: ComparedEvent; second: ComparedEvent };

/** A part of a list, and how long the whole list is. */
export interface Excerpt<Item> {
  items: Item[];
  count: number;
}

interface Pair {
  firstId: string;
  secondId: string;
}

/** The pairs that wait for a decision of this user, the most similar first. */
export async function listPossibleDuplicates(
  database: Database,
  access: Access,
  limit: number,
): Promise<Excerpt<Compared<StoredPossibleDuplicate>>> {
  return compare(database, access, await database.possibleDuplicates.list(), limit);
}

/** The decisions this user may undo, newest first. */
export async function listDecisions(
  database: Database,
  access: Access,
  limit: number,
): Promise<Excerpt<Compared<MatchDecision>>> {
  return compare(database, access, await database.matchDecisions.list(), limit);
}

/**
 * Decides whether the two events of a pair are the same. It takes effect at once: the published
 * events are built again in the same transaction.
 */
export async function decideDuplicate(
  database: Database,
  access: Access,
  { pairId, verdict }: { pairId: string; verdict: MatchDecision["verdict"] },
  now: Date,
): Promise<void> {
  await database.transaction(async (repositories) => {
    const pair = await repositories.possibleDuplicates.get(pairId);
    if (!pair) throw new NotFoundError("The pair is not waiting for a decision");
    await authorizePair(repositories, access, "update", pair);
    const { id } = await repositories.matchDecisions.decide({
      sourceEventIds: [pair.firstId, pair.secondId],
      verdict,
      reason: pair.reason,
      decidedById: access.userId,
    });
    await record(repositories, access, `duplicate.${verdict}`, id, pair);
    await publishWithin(repositories, now);
  });
}

/** Leaves the pair of a decision to the rules again, which also takes effect at once. */
export async function undoDecision(
  database: Database,
  access: Access,
  { decisionId }: { decisionId: string },
  now: Date,
): Promise<void> {
  await database.transaction(async (repositories) => {
    const decision = await repositories.matchDecisions.get(decisionId);
    if (!decision) throw new NotFoundError("The decision does not exist");
    await authorizePair(repositories, access, "update", decision);
    await repositories.matchDecisions.withdraw([decision.firstId, decision.secondId]);
    await record(repositories, access, "duplicate.undone", decisionId, decision);
    await publishWithin(repositories, now);
  });
}

const toProtected = ({ firstId, secondId }: Pair, units: ReadonlyMap<string, string | null>) => ({
  type: "Duplicate" as const,
  firstUnitId: units.get(firstId) ?? null,
  secondUnitId: units.get(secondId) ?? null,
});

async function authorizePair(
  { sourceEvents }: Repositories,
  access: Access,
  action: Action,
  pair: Pair,
): Promise<void> {
  const units = await sourceEvents.listUnitIds([pair.firstId, pair.secondId]);
  authorize(access, action, toProtected(pair, units));
}

const record = (
  { auditLog }: Repositories,
  access: Access,
  action: string,
  targetId: string,
  { firstId, secondId }: Pair,
) =>
  auditLog.record({
    actorId: access.userId,
    action,
    targetType: "MatchDecision",
    targetId,
    details: { firstId, secondId },
  });

/** Leaves out what the user may not see, and adds the events to the first `limit` pairs. */
async function compare<Row extends Pair>(
  { sourceEvents, sources }: Database,
  access: Access,
  rows: Row[],
  limit: number,
): Promise<Excerpt<Compared<Row>>> {
  const idsOf = (pairs: Pair[]) => [
    ...new Set(pairs.flatMap(({ firstId, secondId }) => [firstId, secondId])),
  ];
  const units = await sourceEvents.listUnitIds(idsOf(rows));
  const visible = rows.filter((row) => isAllowed(access, "read", toProtected(row, units)));
  const shown = visible.slice(0, limit);

  const [stored, allSources] = [await sourceEvents.listByIds(idsOf(shown)), await sources.list()];
  const names = new Map(allSources.map(({ id, name }) => [id, name]));
  const events = new Map(
    stored.map(({ id, sourceId, event }): [string, ComparedEvent] => [
      id,
      { event, sourceName: names.get(sourceId) ?? "", unitId: units.get(id) ?? null },
    ]),
  );
  return {
    count: visible.length,
    items: shown.flatMap((row) => {
      const [first, second] = [events.get(row.firstId), events.get(row.secondId)];
      // An event can be deleted with its source between the queries.
      return first && second ? [{ ...row, first, second }] : [];
    }),
  };
}
