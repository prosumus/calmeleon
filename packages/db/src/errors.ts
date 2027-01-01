const sqlState = (error: unknown): unknown =>
  error instanceof Error && "sqlState" in error ? error.sqlState : undefined;

/** Another row already has this value, for example the same name in rules. */
export const isTaken = (error: unknown): boolean => sqlState(error) === "23505";

/** The row cannot be deleted, because others refer to it. */
export const isStillInUse = (error: unknown): boolean => sqlState(error) === "23001";
