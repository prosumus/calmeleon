/** The user who sets up an installation. */
export const ADMIN_USERNAME = "admin";

/** Whether this can be a user name. Case does not matter; names are stored in lower case. */
export const isUsername = (text: string) => /^[a-z0-9][a-z0-9._-]{2,29}$/i.test(text);
