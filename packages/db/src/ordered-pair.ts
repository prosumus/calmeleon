/** Two IDs in the order in which a pair is stored, so that it exists only once. */
export function orderedPair([a, b]: readonly [string, string]) {
  return a < b ? { firstId: a, secondId: b } : { firstId: b, secondId: a };
}
