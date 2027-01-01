import { z } from "zod";

const Settings = z.object({
  APP_URL: z.url({ protocol: /^https?$/ }).transform((url) => new URL(url).origin),
  AUTH_SECRET: z.string().min(32),
  SETUP_CODE: z.string().min(16).optional(),
});

export interface AuthSettings {
  /** Origin under which people reach the website. */
  appUrl: string;
  /** Signs the cookies. The same in all web processes. */
  secret: string;
  /** Proves that whoever sets the first password installed calmeleon. `null` keeps that closed. */
  setupCode: string | null;
}

/**
 * Reads the settings of the login, or `null` if there are none: then there is no administration,
 * only the public website. Error messages name the variables, never their values.
 */
export function readAuthSettings(
  env: Readonly<Record<string, string | undefined>>,
): AuthSettings | null {
  // An empty variable counts as missing, because charts and compose files write them like that.
  const given = Object.fromEntries(
    Object.keys(Settings.shape).flatMap((name) => (env[name] ? [[name, env[name]]] : [])),
  );
  if (!given["AUTH_SECRET"] && !given["SETUP_CODE"]) return null;

  const { data, error } = Settings.safeParse(given);
  if (error) {
    const names = [...new Set(error.issues.map((issue) => String(issue.path[0])))];
    throw new Error(`Missing or invalid settings for the login: ${names.join(", ")}`);
  }
  return {
    appUrl: data.APP_URL,
    secret: data.AUTH_SECRET,
    setupCode: data.SETUP_CODE ?? null,
  };
}
