export interface UnitNode {
  id: string;
  slug: string;
  parentId: string | null;
}

/**
 * The name of every unit in rules: the slugs from the root, such as `example-org/music`.
 * Needs the whole tree, which must have no cycles.
 */
export function unitPaths(units: Iterable<UnitNode>): Map<string, UnitNode["id"]> {
  const byId = new Map(Array.from(units, (unit) => [unit.id, unit]));
  const path = ({ slug, parentId }: UnitNode): string => {
    if (parentId === null) return slug;
    const parent = byId.get(parentId);
    if (!parent) throw new Error(`The parent ${parentId} of a unit is missing from the list`);
    return `${path(parent)}/${slug}`;
  };
  return new Map(Array.from(byId.values(), (unit) => [path(unit), unit.id]));
}
