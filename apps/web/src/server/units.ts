import { withOrigin } from "./address-lookup.ts";
import {
  type Access,
  type Address,
  type AddressOrigin,
  authorize,
  isAllowed,
  parseRuleSet,
  type ProtectedObject,
  unitPaths,
} from "@calmeleon/core";
import {
  type Database,
  isStillInUse,
  isTaken,
  type JobQueue,
  type OrgUnit,
  type OrgUnitInput,
  type Repositories,
} from "@calmeleon/db";

import { unitLabels } from "../admin/unit-labels.ts";
import { forLog } from "./audit-details.ts";
import { type Change, changesOf } from "./changes.ts";
import { ifPossible } from "./if-possible.ts";
import { NameTakenError, NotFoundError, UnitInRulesError, UnitInUseError } from "./errors.ts";

const protectedUnit = ({ id, parentId }: Pick<OrgUnit, "id" | "parentId">): ProtectedObject => ({
  type: "OrgUnit",
  id,
  parentId,
});

/** What the user may do with a unit. */
export interface UnitRights {
  /** Add something below it. */
  extend: boolean;
  delete: boolean;
  /** The units below which it can be moved; `null` stands for the top. */
  moveTo: (string | null)[];
}

export interface UnitDetails {
  unit: OrgUnit;
  /** All units, to show the place of this one. */
  units: OrgUnit[];
  rights: UnitRights;
  changes: Change[];
}

/** The units that the user may edit. */
export async function listEditableUnits(database: Database, access: Access): Promise<OrgUnit[]> {
  return (await database.orgUnits.list()).filter((unit) =>
    isAllowed(access, "read", protectedUnit(unit)),
  );
}

/** The same units as ID and name with path, for a choice in a form. */
export async function listUnitChoices(
  database: Database,
  access: Access,
): Promise<[string, string][]> {
  const [units, editable] = await Promise.all([
    database.orgUnits.list(),
    listEditableUnits(database, access),
  ]);
  const ids = new Set(editable.map(({ id }) => id));
  return [...unitLabels(units)].filter(([id]) => ids.has(id));
}

/** A unit, or `null` if it does not exist or belongs to others. */
export async function getUnitDetails(
  database: Database,
  access: Access,
  id: string,
): Promise<UnitDetails | null> {
  const units = await database.orgUnits.list();
  const unit = units.find((each) => each.id === id);
  if (!unit || !isAllowed(access, "read", protectedUnit(unit))) return null;
  const [below, changes] = await Promise.all([
    database.orgUnits.listSubtreeIds(id),
    changesOf(database, "OrgUnit", unit),
  ]);
  const moveTo = [null, ...units.map((each) => each.id)].filter(
    (parentId) =>
      parentId !== unit.parentId &&
      (parentId === null || !below.includes(parentId)) &&
      isAllowed(access, "move", protectedUnit(unit), protectedUnit({ id, parentId })),
  );
  return {
    unit,
    units,
    rights: {
      extend: isAllowed(access, "create", protectedUnit({ id: "", parentId: id })),
      delete: isAllowed(access, "delete", protectedUnit(unit)),
      moveTo,
    },
    changes,
  };
}

/** Whether the user may add organisations, which have no unit above them. */
export const mayCreateOrganisation = (access: Access) =>
  isAllowed(access, "create", protectedUnit({ id: "", parentId: null }));

export async function createUnit(
  database: Database,
  access: Access,
  input: OrgUnitInput,
): Promise<OrgUnit> {
  const { parentId } = input;
  authorize(access, "create", protectedUnit({ id: "", parentId }));
  return explainRefusal(() =>
    database.transaction(async ({ orgUnits, auditLog }) => {
      if (parentId !== null) await requireUnit(orgUnits, parentId);
      const unit = await orgUnits.create(input);
      await auditLog.record({
        actorId: access.userId,
        action: "unit.created",
        targetType: "OrgUnit",
        targetId: unit.id,
        details: forLog({ ...input }),
      });
      return unit;
    }),
  );
}

/** What can be changed about a unit. */
export type UnitChanges = Partial<Pick<OrgUnit, "name" | "slug" | "parentId"> & AddressAndContact>;
type AddressAndContact = Address & AddressOrigin & Pick<OrgUnit, "email" | "phone" | "website">;

/**
 * Changes what is given: the name, the short name, which is part of the unit's path in rules, the
 * address, the contact data, and the place in the tree. A unit moves with everything below it; `null` puts it at the top.
 */
export async function updateUnit(
  database: Database,
  access: Access,
  queue: JobQueue,
  unitId: string,
  { parentId, ...fields }: UnitChanges,
): Promise<void> {
  await explainRefusal(() =>
    database.transaction(async (repositories) => {
      const { orgUnits, auditLog } = repositories;
      const unit = await requireUnit(orgUnits, unitId);
      if (Object.keys(fields).length > 0 || parentId === undefined)
        authorize(access, "update", protectedUnit(unit));
      if (parentId !== undefined) {
        authorize(access, "move", protectedUnit(unit), protectedUnit({ id: unitId, parentId }));
      }
      const { name = unit.name, slug = unit.slug, ...givenAddress } = fields;
      const wanted = { name, slug };
      const address = withOrigin(
        Object.fromEntries(
          Object.entries(givenAddress).filter(
            ([field, value]) => value !== unit[field as keyof AddressAndContact],
          ),
        ) as Partial<AddressAndContact>,
      );
      const hasNewAddress = Object.keys(address).length > 0;
      const isRenamed = wanted.name !== unit.name || wanted.slug !== unit.slug;
      const isMoved = parentId !== undefined && parentId !== unit.parentId;
      if (!isRenamed && !isMoved && !hasNewAddress) return;
      if (isMoved && parentId !== null) await requireUnit(orgUnits, parentId);
      await keepUnitsOfRules(repositories, () =>
        orgUnits.update(unitId, {
          ...(isRenamed && wanted),
          ...address,
          ...(isMoved && { parentId }),
        }),
      );
      const record = (action: string, details: Record<string, string | null>) =>
        auditLog.record({
          actorId: access.userId,
          action,
          targetType: "OrgUnit",
          targetId: unitId,
          details,
        });
      if (isRenamed) await record("unit.renamed", wanted);
      if (hasNewAddress) await record("unit.address-changed", forLog(address));
      if (isMoved) await record("unit.moved", { parentId });
    }),
  );
  await ifPossible(queue.requestPublish());
}

export const renameUnit = (
  database: Database,
  access: Access,
  queue: JobQueue,
  { unitId, ...names }: { unitId: string } & Pick<OrgUnit, "name" | "slug">,
): Promise<void> => updateUnit(database, access, queue, unitId, names);

export const moveUnit = (
  database: Database,
  access: Access,
  queue: JobQueue,
  { unitId, parentId }: { unitId: string; parentId: string | null },
): Promise<void> => updateUnit(database, access, queue, unitId, { parentId });

/** Deletes a unit that has nothing below it. Rights on it end, and its events lose their unit. */
export async function deleteUnit(
  database: Database,
  access: Access,
  queue: JobQueue,
  unitId: string,
): Promise<void> {
  await explainRefusal(() =>
    database.transaction(async (repositories) => {
      const { orgUnits, auditLog } = repositories;
      const unit = await requireUnit(orgUnits, unitId);
      authorize(access, "delete", protectedUnit(unit));
      await keepUnitsOfRules(repositories, () => orgUnits.delete(unitId));
      await auditLog.record({
        actorId: access.userId,
        action: "unit.deleted",
        targetType: "OrgUnit",
        targetId: unitId,
        details: { name: unit.name, slug: unit.slug, parentId: unit.parentId },
      });
    }),
  );
  await ifPossible(queue.requestPublish());
}

async function requireUnit(orgUnits: Repositories["orgUnits"], id: string): Promise<OrgUnit> {
  const unit = await orgUnits.get(id);
  if (!unit) throw new NotFoundError("The unit does not exist");
  return unit;
}

/** Refuses a change after which the active rules would name a unit that does not exist. */
async function keepUnitsOfRules(
  { orgUnits, ruleSets }: Repositories,
  change: () => Promise<unknown>,
): Promise<void> {
  const active = await ruleSets.getActive();
  const countMissing = async () => {
    if (!active) return 0;
    const units = unitPaths(await orgUnits.list()).keys();
    const result = parseRuleSet(active.document, { units });
    return result.ok ? 0 : result.problems.filter(({ code }) => code === "unknown-unit").length;
  };
  const before = await countMissing();
  await change();
  if ((await countMissing()) > before) {
    throw new UnitInRulesError("The active rules name this unit");
  }
}

async function explainRefusal<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (isTaken(error)) throw new NameTakenError("A unit next to it has this short name");
    if (isStillInUse(error)) throw new UnitInUseError("The unit is not empty");
    throw error;
  }
}
