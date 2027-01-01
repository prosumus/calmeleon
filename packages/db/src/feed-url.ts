/**
 * Brings a link as people paste it into the form that is fetched, or returns `null` if it is not
 * an http, https or webcal address. `webcal://` only says "open this in a calendar app"; the file
 * itself is fetched over https.
 */
export function normaliseFeedUrl(input: string): string | null {
  const url = URL.parse(input.trim().replace(/^webcals?:/i, "https:"));
  if (!url || !["http:", "https:"].includes(url.protocol)) return null;
  url.hash = "";
  return url.href;
}

/**
 * Shortens a feed URL for logs. User name, path and query can each contain a private token,
 * so only the server remains.
 */
export function maskFeedUrl(input: string): string {
  const url = normaliseFeedUrl(input);
  return url === null ? "(invalid URL)" : `${new URL(url).origin}/…`;
}
