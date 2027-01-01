/**
 * Splits rows for several statements, because one can have only 65,535 parameters: that many IDs,
 * or that many rows times columns.
 */
export function* chunks<T>(items: readonly T[], size = 2_000): Generator<T[]> {
  for (let start = 0; start < items.length; start += size) yield items.slice(start, start + size);
}
