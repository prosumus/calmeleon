import { z } from "zod";

const flag = z
  .enum(["true", "false"])
  .default("false")
  .transform((value) => value === "true");

const list = (separator: RegExp) => (value: string) =>
  value.split(separator).filter((entry) => entry !== "");

const Settings = z.object({
  APP_URL: z.url({ protocol: /^https?$/ }).transform((url) => new URL(url).origin),
  AUTH_SECRET: z.string().min(32),
  OIDC_ISSUER: z.url({ protocol: /^https?$/ }).transform((url) => url.replace(/\/+$/, "")),
  OIDC_CLIENT_ID: z.string().min(1),
  OIDC_CLIENT_SECRET: z.string().min(1),
  OIDC_SCOPES: z.string().default("openid email profile").transform(list(/\s+/)),
  OIDC_TRUST_EMAIL: flag,
  ADMIN_EMAILS: z
    .string()
    .default("")
    .transform((value) => list(/[\s,]+/)(value.toLowerCase())),
});

export interface AuthSettings {
  /** Origin under which people reach the website. */
  appUrl: string;
  /** Signs the cookies. The same in all web processes. */
  secret: string;
  issuer: string;
  clientId: string;
  clientSecret: string;
  scopes: string[];
  /** Treat e-mail addresses as verified although the provider does not say so. */
  trustEmail: boolean;
  /** Addresses whose owners become admins when they log in, in lower case. */
  adminEmails: string[];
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
  if (!Object.keys(given).some((name) => name.startsWith("OIDC_"))) return null;

  const { data, error } = Settings.safeParse(given);
  if (error) {
    const names = [...new Set(error.issues.map((issue) => String(issue.path[0])))];
    throw new Error(`Missing or invalid settings for the login: ${names.join(", ")}`);
  }
  return {
    appUrl: data.APP_URL,
    secret: data.AUTH_SECRET,
    issuer: data.OIDC_ISSUER,
    clientId: data.OIDC_CLIENT_ID,
    clientSecret: data.OIDC_CLIENT_SECRET,
    scopes: data.OIDC_SCOPES,
    trustEmail: data.OIDC_TRUST_EMAIL,
    adminEmails: data.ADMIN_EMAILS,
  };
}
