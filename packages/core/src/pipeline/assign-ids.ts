/** An event that is already stored and not a changed occurrence of a series. */
export interface KnownPublished {
  id: string;
  /** The source event it was first made for, if that still exists. */
  originId: string | null;
  createdAt: Date;
  /** Source events it was last built from; empty if it is withdrawn. */
  sourceEventIds: readonly string[];
}

/**
 * Decides which stored event each derived event continues, so that subscribers keep seeing the
 * same ID.
 *
 * - When events are merged, the oldest one stays.
 * - When one is split, it stays with the source event it was first made for.
 * - A source event that comes back, or is split off again, gets back the event first made for it.
 *
 * @returns for each derived event the ID, or `null` if it needs a new one
 */
export function assignEventIds(
  derived: readonly { sourceEventIds: readonly string[] }[],
  known: readonly KnownPublished[],
): (string | null)[] {
  const groupOf = new Map(
    derived.flatMap(({ sourceEventIds }, index) =>
      sourceEventIds.map((id): [string, number] => [id, index]),
    ),
  );
  const ids = derived.map((): string | null => null);

  const oldestFirst = known.toSorted(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1),
  );
  for (const { id, originId, sourceEventIds } of oldestFirst) {
    const members = new Map<number, number>();
    for (const sourceEventId of sourceEventIds) {
      const group = groupOf.get(sourceEventId);
      if (group !== undefined) members.set(group, (members.get(group) ?? 0) + 1);
    }
    const origin = originId === null ? undefined : groupOf.get(originId);
    // An event in use does not leave its members for an origin that was away.
    const candidates =
      members.size > 0 ? [...members.keys()] : origin === undefined ? [] : [origin];
    const [heir] = candidates
      .filter((group) => ids[group] === null)
      .toSorted(
        (a, b) =>
          Number(b === origin) - Number(a === origin) || members.get(b)! - members.get(a)! || a - b,
      );
    if (heir !== undefined) ids[heir] = id;
  }
  return ids;
}
