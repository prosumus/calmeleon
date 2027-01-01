import type { RuleSet } from "@calmeleon/core/rules";
import { expect, test } from "vitest";

import { type EditorAction, editorReducer, selectedRule, startState } from "./editor-state.ts";

const filter = (...names: string[]): RuleSet => ({
  version: 1,
  filter: names.map((name) => ({ name, when: { title: { contains: "a" } }, action: "drop" })),
});
const start = startState(filter("A", "B", "C"));
const run = (actions: EditorAction[], state = start) => actions.reduce(editorReducer, state);
const names = (state = start) => state.current.rules.filter.map(({ name }) => name).join("");
const ruleAt = (index: number, state = start) => state.current.rules.filter[index]!;
const rename = (name: string, typing?: string): EditorAction => ({
  type: "change",
  rule: { ...ruleAt(0), name },
  ...(typing !== undefined && { typing }),
});

test("moves rules within their section, but not beyond its ends", () => {
  const moved = run([{ type: "move", rule: ruleAt(0), by: 1 }]);
  expect(names(moved)).toBe("BAC");
  expect(selectedRule(moved)).toBe(ruleAt(0));
  expect(names(run([{ type: "move", rule: ruleAt(2), by: -1 }]))).toBe("ACB");
  expect(run([{ type: "move", rule: ruleAt(0), by: -1 }])).toBe(start);
  expect(run([{ type: "move", rule: ruleAt(2), by: 1 }])).toBe(start);
});

test("opens a new rule, and the next one after removing", () => {
  const added = run([{ type: "add", section: "organiser", name: "New" }]);
  expect(selectedRule(added)).toMatchObject({ section: "organiser", name: "New" });

  expect(selectedRule(start)).toBe(ruleAt(0));
  const removed = run([{ type: "remove", rule: ruleAt(1) }]);
  expect(names(removed)).toBe("AC");
  expect(selectedRule(removed)?.name).toBe("C");
  expect(selectedRule(run([{ type: "remove", rule: ruleAt(2) }]))?.name).toBe("B");
  expect(selectedRule(startState({ version: 1 }))).toBeUndefined();
});

test("undoes typing in one text as one step", () => {
  const typed = run([rename("x", "1"), rename("xy", "1"), rename("xyz", "2")]);
  expect(names(typed)).toBe("xyzBC");
  const back = run([{ type: "undo" }], typed);
  expect(names(back)).toBe("xyBC");
  expect(names(run([{ type: "undo" }], back))).toBe("ABC");
  expect(names(run([{ type: "undo" }, { type: "undo" }, { type: "undo" }], back))).toBe("ABC");

  const again = run([{ type: "redo" }], back);
  expect(names(again)).toBe("xyzBC");
  expect(run([{ type: "redo" }], again)).toBe(again);
  expect(run([rename("new")], back).future).toEqual([]);
});

test("other changes and changing the rule end a step", () => {
  expect(run([rename("x"), rename("y")]).past).toHaveLength(2);
  const interrupted = run([rename("x", "1"), { type: "select", id: "other" }, rename("y", "1")]);
  expect(interrupted.past).toHaveLength(2);
});

test("remembers at most 100 steps", () => {
  const many = Array.from({ length: 120 }, (_, index) => rename(String(index)));
  expect(run(many).past).toHaveLength(100);
});

test("an import replaces all rules with new IDs and can be undone", () => {
  const imported = run([{ type: "import", ruleSet: filter("D") }]);
  expect(names(imported)).toBe("D");
  expect(ruleAt(0, imported).id).not.toBe(ruleAt(0).id);
  expect(names(run([{ type: "undo" }], imported))).toBe("ABC");
});
