import { FeedError } from "./feed-error.ts";

/**
 * Brings a link as people paste it into the form that is fetched.
 * `webcal://` only says "open this in a calendar app"; the file itself is fetched over https.
 */
export function normaliseFeedUrl(input: string): string {
  const url = URL.parse(input.trim().replace(/^webcals?:/i, "https:"));
  if (!url || !["http:", "https:"].includes(url.protocol)) {
    throw new FeedError("invalid-url", "The link is not a valid http, https or webcal address");
  }
  url.hash = "";
  return url.href;
}

/**
 * Shortens a feed URL for logs. User name, path and query can each contain a private token,
 * so only the server remains.
 */
export function maskFeedUrl(input: string): string {
  try {
    return `${new URL(normaliseFeedUrl(input)).origin}/…`;
  } catch {
    return "(invalid URL)";
  }
}
