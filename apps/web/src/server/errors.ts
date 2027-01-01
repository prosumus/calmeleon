/** The object of a request does not exist (any more). */
export class NotFoundError extends Error {
  override name = "NotFoundError";
}

/** An admin tried to give up the own role, which could leave nobody to undo it. */
export class OwnRoleError extends Error {
  override name = "OwnRoleError";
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
