import { expect, test } from "vitest";

import { nearestPosition, toPosition } from "./address.ts";

const node = (id: string, parentId: string | null, latitude: number | null = null) => ({
  id,
  parentId,
  latitude,
  longitude: latitude === null ? null : 0,
});
const byId = (...nodes: ReturnType<typeof node>[]) => new Map(nodes.map((each) => [each.id, each]));

const tree = byId(
  node("city", null),
  node("hall", "city", 50),
  node("floor", "hall"),
  node("room", "floor"),
  node("stage", "hall", 0),
);

test.each([
  ["room", "hall", 50],
  ["hall", "hall", 50],
  ["stage", "stage", 0],
])("%s is where %s is", (id, nearest, latitude) => {
  expect(nearestPosition(id, tree)).toMatchObject({ id: nearest, latitude, longitude: 0 });
});

test.each(["city", "missing", null])("%s has no coordinates", (id) => {
  expect(nearestPosition(id, tree)).toBeNull();
});

test("a loop ends", () => {
  expect(nearestPosition("a", byId(node("a", "b"), node("b", "a")))).toBeNull();
});

test("half a pair is no position", () => {
  expect(toPosition({ latitude: 50, longitude: null })).toBeNull();
});
