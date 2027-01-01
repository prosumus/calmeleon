/** Minutes between two syncs, as offered in the form. */
export const INTERVALS = [15, 30, 60, 180, 720, 1440] as const;

/** Stands for "no unit" in the form, because a choice cannot be empty. */
export const NO_UNIT = "none";

export const MAX_URL_LENGTH = 2000;
export const MAX_PERMISSION_LENGTH = 1000;
/** Priorities go from its negative to this. */
export const MAX_PRIORITY = 100;
