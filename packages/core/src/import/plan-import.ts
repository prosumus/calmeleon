import type { Instant, SourceEvent } from "../events/source-event.ts";
import type { FeedProblem } from "../ics/parsed-feed.ts";
import { MISSING_UID_PREFIX } from "../ics/parse-event.ts";
import { isOver } from "../series/is-over.ts";

export interface KnownEvent {
  id: string;
  event: SourceEvent;
  contentHash: string;
  /** Set if the event was already missing from an earlier download. */
  removedAt: Date | null;
}

export interface ReceivedEvent {
  event: SourceEvent;
  /** Equal for equal events. */
  contentHash: string;
}

export interface ImportInput {
  /** Everything stored for the source, including removed events. */
  known: readonly KnownEvent[];
  received: readonly ReceivedEvent[];
  /** What the parser reported about the same file. */
  problems: readonly FeedProblem[];
  now: Instant;
  /** The source's default zone, which decides when an all-day event is over. */
  timeZone: string;
  /** How many removals an editor has confirmed. Up to this number nothing is held. */
  acceptedRemovals?: number;
}

export interface ImportPlan {
  /** New, or present again after a removal. */
  added: ReceivedEvent[];
  changed: ReceivedEvent[];
  /** IDs of events that are still ahead but missing from the file. */
  removed: string[];
  /** Too many events vanished at once. Nothing may be stored until an editor confirms. */
  held: boolean;
}

/** Compares a complete, valid download with what is stored, and decides what has to change. */
export function planImport({
  known,
  received,
  problems,
  now,
  timeZone,
  acceptedRemovals = 0,
}: ImportInput): ImportPlan {
  const knownByKey = new Map(known.map((stored) => [keyOf(stored.event), stored]));
  const receivedKeys = new Set(received.map(({ event }) => keyOf(event)));

  const added: ReceivedEvent[] = [];
  const changed: ReceivedEvent[] = [];
  for (const delivery of received) {
    const stored = knownByKey.get(keyOf(delivery.event));
    if (!stored || stored.removedAt) added.push(delivery);
    else if (stored.contentHash !== delivery.contentHash) changed.push(delivery);
  }

  const isUnreadable = createUnreadableCheck(problems);
  const ahead = known.filter(({ event, removedAt }) => !removedAt && !isOver(event, now, timeZone));
  const removed = ahead
    .filter(({ event }) => !receivedKeys.has(keyOf(event)) && !isUnreadable(event))
    .map(({ id }) => id);

  const held = removed.length > ahead.length / 2 && removed.length > acceptedRemovals;
  return { added, changed, removed, held };
}

const keyOf = ({ uid, recurrenceId }: SourceEvent) => JSON.stringify([uid, recurrenceId]);

/** Finds events that are still in the file, but in a form the parser had to skip. */
function createUnreadableCheck(problems: readonly FeedProblem[]) {
  const skipped = problems.filter(({ code }) => code === "invalid-event");
  const uids = new Set(skipped.map(({ uid }) => uid));
  // Without a UID it can be any of the events that never had one.
  return ({ uid }: SourceEvent) =>
    uids.has(uid) || (uids.has(null) && uid.startsWith(MISSING_UID_PREFIX));
}
