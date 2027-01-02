/** Feeds can contain anything as a link, such as `javascript:`. Only `http` and `https` are safe. */
export function toWebAddress(url: string | null): string | null {
  const parsed = url === null ? null : URL.parse(url);
  return parsed && /^https?:$/.test(parsed.protocol) ? parsed.href : null;
}
