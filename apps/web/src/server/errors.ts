import type messages from "../../messages/de.json";

/** The object of a request does not exist (any more). */
export class NotFoundError extends Error {
  override name = "NotFoundError";
}

/** An admin tried to take the own access away, which could leave nobody to undo it. */
export class OwnAccountError extends Error {
  override name = "OwnAccountError";
}

/** Another user has this user name. */
export class UsernameTakenError extends Error {
  override name = "UsernameTakenError";
}

/** Key of the message in `login.errors`. */
export type LoginErrorKey = keyof (typeof messages)["login"]["errors"];

/** Somebody could not log in or set a password, for a reason they may know. */
export class LoginError extends Error {
  override name = "LoginError";
  readonly key: LoginErrorKey;

  constructor(key: LoginErrorKey) {
    super(`The login failed: ${key}`);
    this.key = key;
  }
}

export interface ParameterProblem {
  parameter: string;
  code:
    | "unknown-parameter"
    /** The value has the right form, but nothing has this name. */
    | "unknown-value"
    | "invalid-value";
}

/** A request for events has parameters that are not understood. They are never just ignored. */
export class InvalidQueryError extends Error {
  override name = "InvalidQueryError";
  readonly problems: readonly ParameterProblem[];

  constructor(problems: readonly ParameterProblem[]) {
    super(`Invalid parameters: ${problems.map(({ parameter }) => parameter).join(", ")}`);
    this.problems = problems;
  }
}

export interface BodyProblem {
  /** Path of the field, such as `filter.unit`; empty if the body is not an object at all. */
  field: string;
  code: "unknown-field" | "missing" | "invalid-value";
}

/** The body of a request does not have the form that is described. */
export class InvalidBodyError extends Error {
  override name = "InvalidBodyError";
  readonly problems: readonly BodyProblem[];

  constructor(problems: readonly BodyProblem[]) {
    super(`Invalid fields: ${problems.map(({ field }) => field).join(", ")}`);
    this.problems = problems;
  }
}

/** A request that needs a login comes from nobody. */
export class UnauthorizedError extends Error {
  override name = "UnauthorizedError";
}

/** A browser sent a change with the login of its user, but from another website. */
export class ForeignOriginError extends Error {
  override name = "ForeignOriginError";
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

/** Another place at the same spot has this name. */
export class PlaceNameTakenError extends Error {
  override name = "PlaceNameTakenError";
}

/** There is still something below the place. */
export class PlaceInUseError extends Error {
  override name = "PlaceInUseError";
}

/** A place of this kind cannot be there, such as a city in a building. */
export class PlaceMisfitError extends Error {
  override name = "PlaceMisfitError";
}

/** A sync of the source is waiting or running already. */
export class SyncBusyError extends Error {
  override name = "SyncBusyError";
}

/** The latest run of the source does not wait for a confirmation (any more). */
export class NotHeldError extends Error {
  override name = "NotHeldError";
}
