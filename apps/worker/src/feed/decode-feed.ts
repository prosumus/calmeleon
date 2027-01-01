/**
 * Turns the bytes of a feed into text. ICS files are UTF-8 by standard, but some servers send
 * older encodings or announce the wrong one. Bytes that are valid UTF-8 are therefore read as
 * such, whatever the server says.
 */
export function decodeFeed(bytes: Uint8Array, contentType?: string): string {
  const utf16 = (["utf-16le", "utf-16be"] as const).find((encoding) =>
    encoding === "utf-16le"
      ? bytes[0] === 0xff && bytes[1] === 0xfe
      : bytes[0] === 0xfe && bytes[1] === 0xff,
  );
  const announced = /;\s*charset\s*=\s*"?([^\s;"]+)/i.exec(contentType ?? "")?.[1];

  for (const encoding of [utf16, "utf-8", announced]) {
    if (!encoding) continue;
    try {
      return new TextDecoder(encoding, { fatal: true }).decode(bytes);
    } catch {
      // Unknown encoding, or the bytes do not fit it.
    }
  }
  return new TextDecoder("windows-1252").decode(bytes);
}
