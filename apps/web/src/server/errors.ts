/** The object of a request does not exist (any more). */
export class NotFoundError extends Error {
  override name = "NotFoundError";
}

/** An admin tried to give up the own role, which could leave nobody to undo it. */
export class OwnRoleError extends Error {
  override name = "OwnRoleError";
}
