/**
 * Turns the bytes of a feed into text. ICS files are UTF-8 by standard, but some servers send
 * older encodings or announce the wrong one. Bytes that are valid UTF-8 are therefore read as
 * such, whatever the server says. NUL characters are left out.
 */
export function decodeFeed(bytes: Uint8Array, contentType?: string): string {
  const utf16 = (["utf-16le", "utf-16be"] as const).find((encoding) =>
    encoding === "utf-16le"
      ? bytes[0] === 0xff && bytes[1] === 0xfe
      : bytes[0] === 0xfe && bytes[1] === 0xff,
  );
  const announced = /;\s*charset\s*=\s*"?([^\s;"]+)/i.exec(contentType ?? "")?.[1];

  const text =
    (utf16 && tryDecode(bytes, utf16)) ??
    tryDecode(bytes, "utf-8") ??
    tryDecode(unfold(bytes), "utf-8") ??
    (announced && tryDecode(bytes, announced)) ??
    new TextDecoder("windows-1252").decode(bytes);
  // PostgreSQL cannot store this character, so a single one would block the whole feed.
  return text.replaceAll("\0", "");
}

/** `undefined` if the encoding is unknown or the bytes do not fit it. */
function tryDecode(bytes: Uint8Array, encoding: string): string | undefined {
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

/**
 * Joins folded lines. Some programs fold after a number of bytes, in the middle of a letter,
 * which leaves no valid UTF-8 until the lines are joined again.
 */
function unfold(bytes: Uint8Array): Uint8Array {
  const oneCharacterPerByte = Buffer.from(bytes).toString("latin1");
  return Buffer.from(oneCharacterPerByte.replace(/\r?\n[ \t]/g, ""), "latin1");
}
