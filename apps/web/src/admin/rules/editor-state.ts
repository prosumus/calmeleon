import type { RuleSet } from "@calmeleon/core/rules";

import {
  type EditorRule,
  type EditorRules,
  fromRuleSet,
  newRule,
  type Section,
  sections,
} from "./editor-rules.ts";

const MAX_STEPS = 100;

/** Everything the editor remembers: the rules, the rule that is open, and the steps to undo. */
export interface EditorState {
  current: EditorRules;
  /** Earlier states, the latest last. */
  past: EditorRules[];
  /** States that were undone, the next one last. */
  future: EditorRules[];
  /** The text that is being typed. Typing in one text is one step. */
  typing: string | null;
  selectedId: string | null;
  /** For IDs that were not used before. */
  nextId: number;
}

export type EditorAction =
  /** `typing` names the text in which somebody typed, if the change is nothing else. */
  | { type: "change"; rule: EditorRule; typing?: string | null }
  | { type: "add"; section: Section; name: string }
  | { type: "remove"; rule: EditorRule }
  | { type: "move"; rule: EditorRule; by: 1 | -1 }
  | { type: "import"; ruleSet: RuleSet }
  | { type: "select"; id: string }
  | { type: "undo" }
  | { type: "redo" };

export const startState = (ruleSet: RuleSet): EditorState => ({
  current: fromRuleSet(ruleSet, "r"),
  past: [],
  future: [],
  typing: null,
  selectedId: null,
  nextId: 1,
});

/** The open rule: the one that was chosen, or else the first. */
export function selectedRule({ current, selectedId }: EditorState): EditorRule | undefined {
  const all = sections.flatMap((section) => current.rules[section]);
  return all.find(({ id }) => id === selectedId) ?? all[0];
}

function step(state: EditorState, next: EditorRules, typing: string | null = null): EditorState {
  const continues = typing !== null && typing === state.typing;
  return {
    ...state,
    current: next,
    past: continues ? state.past : [...state.past, state.current].slice(-MAX_STEPS),
    future: [],
    typing,
  };
}

const withSection = (rules: EditorRules, section: Section, content: EditorRule[]): EditorRules => ({
  ...rules,
  rules: { ...rules.rules, [section]: content },
});

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  const { current, past, future, nextId } = state;
  switch (action.type) {
    case "change": {
      const { rule, typing } = action;
      const content = current.rules[rule.section].map((old) => (old.id === rule.id ? rule : old));
      return step(state, withSection(current, rule.section, content), typing);
    }
    case "add": {
      const rule = newRule(action.section, `n${nextId}`, action.name);
      const content = [...current.rules[action.section], rule];
      const next = step(state, withSection(current, action.section, content));
      return { ...next, selectedId: rule.id, nextId: nextId + 1 };
    }
    case "remove": {
      const content = current.rules[action.rule.section];
      const index = content.findIndex(({ id }) => id === action.rule.id);
      const rest = content.toSpliced(index, 1);
      const next = step(state, withSection(current, action.rule.section, rest));
      return { ...next, selectedId: (rest[index] ?? rest[index - 1])?.id ?? null };
    }
    case "move": {
      const content = current.rules[action.rule.section];
      const index = content.findIndex(({ id }) => id === action.rule.id);
      const other = content[index + action.by];
      if (!other) return state;
      const moved = content.with(index, other).with(index + action.by, content[index]!);
      // Otherwise the first rule is open, which is another one now.
      return {
        ...step(state, withSection(current, action.rule.section, moved)),
        selectedId: action.rule.id,
      };
    }
    case "import": {
      const next = step(state, fromRuleSet(action.ruleSet, `n${nextId}`));
      return { ...next, selectedId: null, nextId: nextId + 1 };
    }
    case "select":
      return { ...state, selectedId: action.id, typing: null };
    case "undo": {
      const previous = past.at(-1);
      if (!previous) return state;
      const steps = { past: past.slice(0, -1), future: [...future, current] };
      return { ...state, current: previous, ...steps, typing: null };
    }
    case "redo": {
      const next = future.at(-1);
      if (!next) return state;
      const steps = { past: [...past, current], future: future.slice(0, -1) };
      return { ...state, current: next, ...steps, typing: null };
    }
  }
}
