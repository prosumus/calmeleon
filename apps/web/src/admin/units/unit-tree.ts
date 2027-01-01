import type { OrgUnit } from "@calmeleon/db";

import { unitLabels } from "../unit-labels.ts";

export interface UnitNode {
  id: string;
  /** The name; at the top of the tree with the units above it, which are not shown. */
  label: string;
  children: UnitNode[];
}

/** Arranges the editable units. Those whose parent belongs to others are at the top. */
export function unitTree(units: readonly OrgUnit[], editable: readonly OrgUnit[]): UnitNode[] {
  const labels = unitLabels(units);
  const ids = new Set(editable.map(({ id }) => id));
  const byLabel = (a: UnitNode, b: UnitNode) => a.label.localeCompare(b.label, "de");
  const childrenOf = (parentId: string): UnitNode[] =>
    editable
      .filter((unit) => unit.parentId === parentId)
      .map(({ id, name }) => ({ id, label: name, children: childrenOf(id) }))
      .toSorted(byLabel);
  return editable
    .filter(({ parentId }) => parentId === null || !ids.has(parentId))
    .map(({ id }) => ({ id, label: labels.get(id) ?? "", children: childrenOf(id) }))
    .toSorted(byLabel);
}
