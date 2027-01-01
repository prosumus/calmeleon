import { isMap, isNode, isPair, isScalar, LineCounter, parseDocument, stringify } from "yaml";
import type { Document, Node } from "yaml";

import type { RuleSetProblem } from "./problems.ts";
import { parseRuleSet, type RuleSet, type RuleSetContext, type RuleSetResult } from "./rule-set.ts";

const MAX_LENGTH = 1_000_000;

/** Offset of the value at `path`, or of the closest place around it that exists. */
function findOffset(document: Document, { code, path }: RuleSetProblem): number {
  for (let length = path.length; length > 0; length--) {
    const key = path[length - 1];
    const parent = document.getIn(path.slice(0, length - 1), true);
    // A wrong key is the problem itself; otherwise the value is.
    if (code === "unknown-key" && isMap(parent)) {
      const pair = parent.items.find((item) => isPair(item) && keyText(item.key) === String(key));
      if (isNode(pair?.key) && pair.key.range) return pair.key.range[0];
    }
    const node = document.getIn(path.slice(0, length), true) as Node | undefined;
    if (isNode(node) && node.range) return node.range[0];
  }
  return document.contents?.range?.[0] ?? 0;
}

const keyText = (key: unknown) => String(isScalar(key) ? key.value : key);

/** Checks a rule set in YAML. Problems carry the line and column in the text. */
export function parseRuleSetYaml(text: string, context: RuleSetContext): RuleSetResult {
  if (text.length > MAX_LENGTH) {
    const message = `The text is longer than ${MAX_LENGTH} characters`;
    return { ok: false, problems: [{ code: "too-long", path: [], message }] };
  }

  const lines = new LineCounter();
  const position = (offset: number) => {
    const { line, col } = lines.linePos(offset);
    return { line, column: col };
  };
  const document = parseDocument(text, { lineCounter: lines, prettyErrors: false });
  if (document.errors.length > 0) {
    const problems = document.errors.map(({ message, pos }): RuleSetProblem => ({
      code: "yaml",
      path: [],
      message,
      position: position(pos[0]),
    }));
    return { ok: false, problems };
  }

  let content: unknown;
  try {
    // Aliases could make a small text grow without limit.
    content = document.toJS({ maxAliasCount: 0 });
  } catch (error) {
    return { ok: false, problems: [{ code: "yaml", path: [], message: (error as Error).message }] };
  }

  const result = parseRuleSet(content, context);
  if (result.ok) return result;
  return {
    ok: false,
    problems: result.problems.map((problem) => ({
      ...problem,
      position: position(findOffset(document, problem)),
    })),
  };
}

const order: (keyof RuleSet)[] = ["version", "filter", "transform", "organiser", "duplicates"];

/** Writes a rule set as YAML with its sections in the order in which they apply. */
export function formatRuleSetYaml(ruleSet: RuleSet): string {
  const sections = order.flatMap((key) =>
    ruleSet[key] === undefined ? [] : [[key, ruleSet[key]]],
  );
  // The same object used twice must be written twice, because aliases are refused when reading.
  return stringify(Object.fromEntries(sections), { aliasDuplicateObjects: false, lineWidth: 0 });
}
