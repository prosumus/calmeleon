import type { StoredVector } from "@calmeleon/db";
import { expect, test } from "vitest";

import { planEmbeddings } from "./plan-embeddings.ts";

const event = (id: string, title: string) => ({ id, title, location: null, description: null });

/** What is stored after everything that was missing has been computed. */
function store(model: string, events: ReturnType<typeof event>[]): StoredVector[] {
  return planEmbeddings(model, events, []).missing.flatMap(({ textHash, eventIds }) =>
    eventIds.map((eventId) => ({ eventId, model, textHash })),
  );
}

test("a text is computed once for all events that have it", () => {
  const plan = planEmbeddings(
    "a",
    [event("1", "Yoga"), event("2", "Choir"), event("3", "Yoga")],
    [],
  );

  expect(plan.missing).toMatchObject([
    { text: "Yoga", eventIds: ["1", "3"] },
    { text: "Choir", eventIds: ["2"] },
  ]);
  expect(plan.obsolete).toEqual([]);
});

test("nothing is missing until a text or the model changes", () => {
  const events = [event("1", "Yoga"), event("2", "Choir")];
  const stored = store("a", events);

  expect(planEmbeddings("a", events, stored)).toEqual({ missing: [], obsolete: [] });
  expect(planEmbeddings("a", [events[0]!, event("2", "Band")], stored).missing).toMatchObject([
    { text: "Band", eventIds: ["2"] },
  ]);
  expect(planEmbeddings("b", events, stored).missing).toHaveLength(2);
});

test("the vector of an event that is gone or has lost its title is obsolete", () => {
  const stored = store("a", [event("1", "Yoga"), event("2", "Choir"), event("3", "Band")]);

  expect(planEmbeddings("a", [event("1", "Yoga"), event("2", "")], stored)).toEqual({
    missing: [],
    obsolete: ["2", "3"],
  });
});
