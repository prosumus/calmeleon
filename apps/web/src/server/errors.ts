/** The object of a request does not exist (any more). */
export class NotFoundError extends Error {
  override name = "NotFoundError";
}

/** An admin tried to give up the own role, which could leave nobody to undo it. */
export class OwnRoleError extends Error {
  override name = "OwnRoleError";
}

/** The short name is used already: by another source, or by another unit below the same parent. */
export class NameTakenError extends Error {
  override name = "NameTakenError";
}

/** The unit still has sub-units, sources or published calendars. */
export class UnitInUseError extends Error {
  override name = "UnitInUseError";
}

/** The active rules name the unit by its path, and would lose it. */
export class UnitInRulesError extends Error {
  override name = "UnitInRulesError";
}

/** A sync of the source is waiting or running already. */
export class SyncBusyError extends Error {
  override name = "SyncBusyError";
}

/** The latest run of the source does not wait for a confirmation (any more). */
export class NotHeldError extends Error {
  override name = "NotHeldError";
}
