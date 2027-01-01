export type FeedErrorCode =
  /** Not an http, https or webcal address. */
  | "invalid-url"
  /** The server, or a redirect, points to an internal address. */
  | "address-refused"
  /** No connection, or it broke off. */
  | "network"
  | "timeout"
  | "too-large"
  | "too-many-redirects"
  /** An answer other than the file or "not modified". */
  | "http-status"
  /** The answer is something else than an ICS file, usually a web page. */
  | "not-a-calendar"
  /** The caller stopped the download. */
  | "aborted";

/**
 * A feed could not be fetched. The message never contains the URL, because that can hold a
 * private token; for the same reason the original error is not attached as `cause`.
 */
export class FeedError extends Error {
  override readonly name = "FeedError";
  readonly code: FeedErrorCode;

  constructor(code: FeedErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}
