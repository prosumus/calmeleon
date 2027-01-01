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
