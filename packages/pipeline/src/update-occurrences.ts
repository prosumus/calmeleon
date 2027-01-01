import { listOccurrences, occurrenceWindow } from "@calmeleon/core";
import type { Database, Repositories } from "@calmeleon/db";

/**
 * Brings the occurrences of these events up to date. Call it in the transaction that changes an
 * event. When a changed occurrence is added, moved or withdrawn, pass the ID of its series too.
 */
export async function updateOccurrences(
  { eventOccurrences }: Pick<Repositories, "eventOccurrences">,
  eventIds: string[],
  now: Date,
): Promise<void> {
  if (eventIds.length === 0) return;
  const window = occurrenceWindow(now.toISOString());
  const events = await eventOccurrences.readEvents(eventIds);
  await eventOccurrences.replace(
    new Map(
      events.map((event) => [
        event.id,
        event.withdrawn
          ? []
          : listOccurrences(event, event.replaced, { ...window, timeZone: event.timeZone }),
      ]),
    ),
  );
}

/**
 * Moves the window forward for all events and returns their number. Goes in steps, so that it
 * never blocks many events at once; running it again or stopping in between does no harm.
 */
export async function updateAllOccurrences(
  database: Database,
  now: Date,
  { signal, batchSize = 500 }: { signal?: AbortSignal; batchSize?: number } = {},
): Promise<number> {
  let count = 0;
  let last: string | null = null;
  for (;;) {
    signal?.throwIfAborted();
    const ids: string[] = await database.eventOccurrences.listEventIds(batchSize, last);
    if (ids.length === 0) return count;
    await database.transaction((repositories) => updateOccurrences(repositories, ids, now));
    count += ids.length;
    last = ids.at(-1)!;
  }
}
