import type { FeedFormatErrorCode } from "./parsed-feed.ts";

/** One `BEGIN` … `END` block of a calendar as unfolded lines. */
export interface Block {
  name: "VEVENT" | "VTIMEZONE";
  lines: string[];
  /** False if another block started, or the calendar ended, before its `END`. */
  complete: boolean;
}

export interface CalendarBlocks {
  /** Properties of the calendar itself, and the lines of components that are not read. */
  lines: string[];
  blocks: Block[];
}

/**
 * Cuts a file into its calendars and these into events and time zones. ical.js gives up on the
 * whole file at the first faulty line; cutting first lets each event fail on its own.
 */
export function splitCalendars(
  text: string,
): { calendars: CalendarBlocks[] } | { error: FeedFormatErrorCode } {
  const calendars: CalendarBlocks[] = [];
  let calendar: CalendarBlocks | undefined;
  let block: Block | undefined;

  for (const line of unfold(text)) {
    const [, keyword, name] = /^(BEGIN|END):\s*([A-Z-]+)\s*$/i.exec(line.toUpperCase()) ?? [];

    if (name === "VCALENDAR") {
      block = undefined;
      if (keyword === "END") {
        calendar = undefined;
      } else {
        if (calendar) return { error: "truncated" };
        calendar = { lines: [], blocks: [] };
        calendars.push(calendar);
      }
    } else if (calendar && keyword === "BEGIN" && (name === "VEVENT" || name === "VTIMEZONE")) {
      block = { name, lines: [line], complete: false };
      calendar.blocks.push(block);
    } else if (block) {
      block.lines.push(line);
      if (keyword === "END" && name === block.name) {
        block.complete = true;
        block = undefined;
      }
    } else {
      calendar?.lines.push(line);
    }
  }

  if (calendar) return { error: "truncated" };
  return calendars.length > 0 ? { calendars } : { error: "not-a-calendar" };
}

/** Joins folded lines and drops empty ones. */
function unfold(text: string): string[] {
  return text
    .replace(/^\uFEFF/, "")
    .replace(/(?:\r\n|\n|\r)[ \t]/g, "")
    .split(/[\r\n]+/)
    .filter((line) => line.trim() !== "");
}
