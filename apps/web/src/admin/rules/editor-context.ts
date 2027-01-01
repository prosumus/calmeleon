"use client";

import type { RuleSetProblem } from "@calmeleon/core/rules";
import { useTranslations } from "next-intl";
import { createContext, use } from "react";

import type { ShownProblem } from "./editor-rules.ts";

export interface Option<Id extends string = string> {
  id: Id;
  label: string;
}

/** What the controls deep inside React Query Builder need to know. */
interface EditorSurroundings {
  problems: ReadonlyMap<string, ShownProblem[]>;
  /** Sources by `slug`. */
  sources: readonly Option[];
  /** Units by path. */
  units: readonly Option[];
}

export const EditorContext = createContext<EditorSurroundings>({
  problems: new Map(),
  sources: [],
  units: [],
});

export const useSurroundings = () => use(EditorContext);

/** Translates a problem. */
export function useProblemText(): (problem: RuleSetProblem & { part?: string }) => string {
  const t = useTranslations("admin.areas.rules");
  return ({ code, part }) => {
    const text = t(`problems.${code}`);
    return part === undefined ? text : t("problemPart", { problem: text, part });
  };
}

/** The problems of one part of the editor as text, or `null` if it has none. */
export function useProblemsAt(target: string): string | null {
  const { problems } = useSurroundings();
  const toText = useProblemText();
  const own = problems.get(target);
  return own ? own.map(toText).join(" ") : null;
}
