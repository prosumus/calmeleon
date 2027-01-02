import ICAL from "ical.js";

import { DEFAULT_TIME_ZONE, ianaName } from "../time-zone.ts";
import { splitCalendars, type Block, type CalendarBlocks } from "./content-lines.ts";
import { parseEvent, type ParsedEvent } from "./parse-event.ts";
import {
  FeedFormatError,
  type FeedProblem,
  type FeedProblemCode,
  type ParsedFeed,
} from "./parsed-feed.ts";
import { createZoneResolver } from "./zones.ts";

/**
 * Increase it whenever events get new fields. The next sync of a source then reads its file again,
 * even if the server says that nothing changed.
 */
export const FEED_READER_VERSION = 3;

export interface ParseFeedOptions {
  /** IANA name of the time zone for times without one. */
  defaultTimeZone?: string;
}

/**
 * Reads an ICS file. Faulty events are skipped and reported in `problems`.
 *
 * @throws FeedFormatError if the file as a whole cannot be used
 */
export function parseFeed(
  text: string,
  { defaultTimeZone = DEFAULT_TIME_ZONE }: ParseFeedOptions = {},
): ParsedFeed {
  if (!ianaName(defaultTimeZone)) throw new RangeError(`Unknown time zone: ${defaultTimeZone}`);
  const result = splitCalendars(text);
  if ("error" in result) throw new FeedFormatError(result.error);

  const problems: FeedProblem[] = [];
  const kept = new Map<string, ParsedEvent & { position: number }>();
  let position = 0;

  for (const { blocks } of result.calendars) {
    const resolveZone = createZoneResolver(
      blocks.filter(({ name }) => name === "VTIMEZONE").map(({ lines }) => lines),
      defaultTimeZone,
    );
    for (const block of blocks) {
      if (block.name !== "VEVENT") continue;
      position += 1;

      const parsed = tryParse(block, () =>
        parseEvent(block.lines, { resolveZone, defaultTimeZone }),
      );
      if (!parsed) {
        problems.push({ code: "invalid-event", position, uid: findUid(block), skipped: true });
        continue;
      }
      const { event } = parsed;
      const report = (code: FeedProblemCode, at: number, skipped = false) =>
        problems.push({ code, position: at, uid: event.uid, skipped });
      for (const code of parsed.problems) report(code, position);

      const key = JSON.stringify([event.uid, event.recurrenceId]);
      const other = kept.get(key);
      if (other && isNewer(other, parsed)) {
        report("duplicate", position, true);
      } else {
        if (other) report("duplicate", other.position, true);
        kept.set(key, { ...parsed, position });
      }
    }
  }

  if (position > 0 && kept.size === 0) throw new FeedFormatError("no-valid-event");
  return {
    name: readName(result.calendars),
    events: [...kept.values()].sort((a, b) => a.position - b.position).map(({ event }) => event),
    problems,
  };
}

function tryParse(block: Block, parse: () => ParsedEvent): ParsedEvent | null {
  if (!block.complete) return null;
  try {
    return parse();
  } catch {
    return null; // ical.js and Temporal throw for every kind of invalid content.
  }
}

/** If both are equally new, the later one in the file counts. */
function isNewer({ revision: a }: ParsedEvent, { revision: b }: ParsedEvent): boolean {
  return a.sequence === b.sequence ? a.changedAt > b.changedAt : a.sequence > b.sequence;
}

/** Reads the `UID` of an event that is otherwise unreadable. */
function findUid({ lines }: Block): string | null {
  return readProperty(lines, /^UID[;:]/i);
}

function readName(calendars: CalendarBlocks[]): string | null {
  return readProperty(
    calendars.flatMap(({ lines }) => lines),
    /^(?:X-WR-CALNAME|NAME)[;:]/i,
  );
}

function readProperty(lines: string[], pattern: RegExp): string | null {
  const line = lines.find((candidate) => pattern.test(candidate));
  // Read as SUMMARY, because ical.js unescapes only the properties it knows as text.
  const value = line?.replace(/^[^;:]+/, "SUMMARY");
  if (!value) return null;
  try {
    const [, , , text] = ICAL.parse.property(value) as [string, object, string, unknown];
    return String(text).trim() || null;
  } catch {
    return null;
  }
}
