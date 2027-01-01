import { unitPaths } from "@calmeleon/core";
import type { OrgUnit } from "@calmeleon/db";

type Named = Pick<OrgUnit, "id" | "name" | "parentId">;

/** The names of an entry and everything above it, for lists: "Country › City › Town hall". */
export function treeLabels(entries: readonly Named[]): Map<string, string> {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const label = (entry: Named): string => {
    const parent = entry.parentId === null ? undefined : byId.get(entry.parentId);
    return parent ? `${label(parent)} › ${entry.name}` : entry.name;
  };
  return new Map(
    entries
      .map((entry): [string, string] => [entry.id, label(entry)])
      .toSorted(([, a], [, b]) => a.localeCompare(b, "de")),
  );
}

/** The names of units: "City › Music school". */
export const unitLabels = (units: readonly OrgUnit[]): Map<string, string> => treeLabels(units);

/** The same names by the path that rules use, such as `city/music-school`. */
export function unitPathLabels(units: readonly OrgUnit[]): Map<string, string> {
  const pathsById = new Map(Array.from(unitPaths(units), ([path, id]) => [id, path]));
  return new Map(Array.from(unitLabels(units), ([id, label]) => [pathsById.get(id)!, label]));
}
