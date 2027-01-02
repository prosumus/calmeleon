import { describe, expect, test } from "vitest";

import { NO_FURTHER_FIELDS } from "../events/further-fields.ts";
import type { SourceEvent } from "../events/source-event.ts";
import type { FeedProblem } from "../ics/parsed-feed.ts";
import { planImport, type ImportInput, type KnownEvent } from "./plan-import.ts";

const now = "2027-03-01T12:00:00Z";
const future = "2027-04-01";
const past = "2027-02-01";

function event(uid: string, startsOn = future, changes: Partial<SourceEvent> = {}): SourceEvent {
  const endsOn = Temporal.PlainDate.from(startsOn).add({ days: 1 }).toString();
  return {
    uid,
    recurrenceId: null,
    title: uid,
    description: null,
    location: null,
    organizer: null,
    contact: null,
    categories: [],
    url: null,
    status: "confirmed",
    visibility: "public",
    time: { allDay: true, startsOn, endsOn },
    recurrence: null,
    ...NO_FURTHER_FIELDS,
    raw: "",
    ...changes,
  };
}

const known = (stored: SourceEvent, changes: Partial<KnownEvent> = {}): KnownEvent => ({
  id: stored.uid,
  event: stored,
  contentHash: "1",
  removedAt: null,
  ...changes,
});
const received = (delivered: SourceEvent, contentHash = "1") => ({ event: delivered, contentHash });
const unreadable = (uid: string | null): FeedProblem => ({
  code: "invalid-event",
  position: 1,
  uid,
  skipped: true,
});

const plan = (input: Partial<ImportInput>) =>
  planImport({
    known: [],
    received: [],
    problems: [],
    now,
    timeZone: "Europe/Berlin",
    ...input,
  });
const names = (uids: string) => uids.split("").map((uid) => event(uid));

describe("comparison", () => {
  test("finds new, changed and equal events", () => {
    const result = plan({
      known: [known(event("equal")), known(event("changed"))],
      received: [received(event("equal")), received(event("changed"), "2"), received(event("new"))],
    });

    expect(result).toEqual({
      added: [received(event("new"))],
      changed: [received(event("changed"), "2")],
      removed: [],
      held: false,
    });
  });

  test("tells a series from its changed dates", () => {
    const exception = event("course", future, { recurrenceId: future });
    const result = plan({
      known: [known(event("course"))],
      received: [received(event("course")), received(exception)],
    });

    expect(result.added).toEqual([received(exception)]);
  });

  test("counts an event that is back after a removal as added", () => {
    const stored = known(event("back"), { removedAt: new Date(now) });

    expect(plan({ known: [stored], received: [received(event("back"))] }).added).toHaveLength(1);
  });
});

describe("removal", () => {
  test("affects only events that are still ahead", () => {
    const stored = [event("stays"), event("also"), event("gone"), event("past", past)];
    const result = plan({
      known: stored.map((item) => known(item)),
      received: [received(event("stays")), received(event("also"))],
    });

    expect(result).toMatchObject({ removed: ["gone"], held: false });
  });

  test("does not repeat", () => {
    const stored = known(event("gone"), { removedAt: new Date(now) });

    expect(plan({ known: [stored] })).toMatchObject({ removed: [], held: false });
  });

  test("includes a series that started in the past and goes on", () => {
    const recurrence = { rules: ["FREQ=WEEKLY"], additional: [], excluded: [] };
    const stored = [event("series", past, { recurrence }), event("stays")];
    const result = plan({
      known: stored.map((item) => known(item)),
      received: [received(event("stays"))],
    });

    expect(result).toMatchObject({ removed: ["series"], held: false });
  });

  test("spares an event that is in the file but unreadable", () => {
    const stored = [event("broken"), event("missing-uid:2027-04-01:x"), event("a"), event("b")];
    const input = {
      known: stored.map((item) => known(item)),
      received: [received(event("a")), received(event("b"))],
    };

    expect(plan({ ...input, problems: [unreadable("broken")] }).removed).toEqual([
      "missing-uid:2027-04-01:x",
    ]);
    expect(plan({ ...input, problems: [unreadable(null)] }).removed).toEqual(["broken"]);
  });

  test("is not prevented by a duplicate in the file", () => {
    const moved = event("course", future, { recurrenceId: future });
    const result = plan({
      known: [known(event("course")), known(moved, { id: "moved" })],
      received: [received(event("course"))],
      problems: [{ code: "duplicate", position: 1, uid: "course", skipped: true }],
    });

    expect(result.removed).toEqual(["moved"]);
  });
});

describe("mass removal", () => {
  const stored = names("abcd").map((item) => known(item));

  test.each([
    ["half of the events", "ab", false],
    ["more than half", "a", true],
    ["all", "", true],
  ])("of %s", (_name, left, held) => {
    expect(plan({ known: stored, received: names(left).map((item) => received(item)) }).held).toBe(
      held,
    );
  });

  test("is measured against the events ahead, not the past ones", () => {
    const history = Array.from({ length: 10 }, (_, index) => known(event(`old${index}`, past)));

    expect(plan({ known: [...history, ...stored] }).held).toBe(true);
  });

  test("goes through once confirmed, but only up to the confirmed number", () => {
    const left = [received(event("a"))];

    expect(plan({ known: stored, received: left, acceptedRemovals: 3 })).toMatchObject({
      removed: ["b", "c", "d"],
      held: false,
    });
    expect(plan({ known: stored, acceptedRemovals: 3 }).held).toBe(true);
  });
});
