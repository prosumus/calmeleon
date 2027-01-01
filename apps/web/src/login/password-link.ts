/**
 * The address under which a user sets the password. What follows `#` stays in the browser, so the
 * secret appears in no log of a server.
 */
export const passwordLink = (
  appUrl: string,
  { username, secret }: { username: string; secret: string },
) => `${appUrl}/login/password#${username}.${secret}`;

/** Reads the part of a link after `#`. User names may contain dots, secrets do not. */
export function readPasswordLink(hash: string): { username: string; secret: string } | null {
  const [, username, secret] = /^#?([^#]+)\.([\w-]+)$/.exec(hash) ?? [];
  return username !== undefined && secret !== undefined ? { username, secret } : null;
}
