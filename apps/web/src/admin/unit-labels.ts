import type { OrgUnit } from "@calmeleon/db";

/** The names of a unit and everything above it, for lists: "City › Music school". */
export function unitLabels(units: readonly OrgUnit[]): Map<string, string> {
  const byId = new Map(units.map((unit) => [unit.id, unit]));
  const label = (unit: OrgUnit): string => {
    const parent = unit.parentId === null ? undefined : byId.get(unit.parentId);
    return parent ? `${label(parent)} › ${unit.name}` : unit.name;
  };
  return new Map(
    units
      .map((unit): [string, string] => [unit.id, label(unit)])
      .toSorted(([, a], [, b]) => a.localeCompare(b, "de")),
  );
}
