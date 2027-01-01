"use client";

import type { RuleSet } from "@calmeleon/core/rules";
import { Button, Card, Link } from "@heroui/react";
import { useTranslations } from "next-intl";
import {
  startTransition,
  useActionState,
  useDeferredValue,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";

import { adminAreaPath } from "../areas.ts";
import { saveAction } from "./actions.ts";
import { EditorContext, type Option, useProblemText } from "./editor-context.ts";
import { checkRules, type EditorRules, locateProblems, toDocument } from "./editor-rules.ts";
import { editorReducer, selectedRule, startState } from "./editor-state.ts";
import { RedoIcon, UndoIcon } from "./icons.tsx";
import { RuleForm } from "./rule-form.tsx";
import { RuleList } from "./rule-list.tsx";
import { useLeaveWarning } from "./use-leave-warning.ts";
import type { VersionInfo } from "./version-list.tsx";
import { YamlExchange } from "./yaml-exchange.tsx";

interface RuleEditorProps {
  /** The version that the editor starts from, or `null` if there is none yet. */
  base: VersionInfo | null;
  document: RuleSet;
  units: readonly Option[];
  sources: readonly Option[];
}

/** Edits a rule set. Saving creates a new version, which is not in use until it is activated. */
export function RuleEditor({ base, document, units, sources }: RuleEditorProps) {
  const t = useTranslations("admin.areas.rules");
  const tErrors = useTranslations("admin.actionErrors");
  const toText = useProblemText();
  const [state, dispatch] = useReducer(editorReducer, document, startState);
  const [saved, save, isSaving] = useActionState(saveAction, {});
  const [submitted, setSubmitted] = useState<EditorRules | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);

  // Checking many rules takes longer than a key press. Typing must not wait for it.
  const checked = useDeferredValue(state.current);
  const problems = useMemo(() => {
    const own = checkRules(
      checked,
      units.map(({ id }) => id),
    );
    // The server knows better, for example if a unit was deleted meanwhile.
    return own.all.length === 0 && checked === submitted && saved.result
      ? locateProblems(checked, saved.result)
      : own;
  }, [checked, units, submitted, saved]);
  const surroundings = useMemo(
    () => ({ problems: problems.byTarget, sources, units }),
    [problems, sources, units],
  );

  const isChanged = state.past.length > 0;
  useLeaveWarning(isChanged && !isSaving, t("editor.leave"));

  const rule = selectedRule(state);
  const neighbours = rule ? state.current.rules[rule.section] : [];

  return (
    <EditorContext value={surroundings}>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <p className="grow">
          {base ? (
            <>
              {t("editor.base", { version: base.version, status: t(`status.${base.status}`) })}{" "}
              <Link href={`${adminAreaPath("rules")}/${base.id}`}>{t("editor.toBase")}</Link>
            </>
          ) : (
            t("editor.noBase")
          )}
        </p>
        <Button
          isIconOnly
          variant="ghost"
          aria-label={t("editor.undo")}
          isDisabled={state.past.length === 0}
          onPress={() => dispatch({ type: "undo" })}
        >
          <UndoIcon />
        </Button>
        <Button
          isIconOnly
          variant="ghost"
          aria-label={t("editor.redo")}
          isDisabled={state.future.length === 0}
          onPress={() => dispatch({ type: "redo" })}
        >
          <RedoIcon />
        </Button>
        <Button
          isPending={isSaving}
          isDisabled={!isChanged || problems.all.length > 0}
          onPress={() => {
            setSubmitted(state.current);
            startTransition(() => save(toDocument(state.current).document));
          }}
        >
          {t("editor.save")}
        </Button>
        <div role="status" className="w-full text-end text-muted">
          {problems.all.length > 0
            ? t("editor.problems", { count: problems.all.length })
            : t(isChanged ? "editor.changed" : "editor.unchanged")}
        </div>
        {[...problems.general.map(toText), ...(saved.error ? [tErrors(saved.error)] : [])].map(
          (text) => (
            <p key={text} role="alert" className="w-full text-danger">
              {text}
            </p>
          ),
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[16rem_minmax(0,1fr)]">
        <RuleList
          rules={state.current.rules}
          selectedId={rule?.id}
          faultyRules={problems.faultyRules}
          onSelect={(id) => dispatch({ type: "select", id })}
          onAdd={(section) => {
            dispatch({ type: "add", section, name: t("list.newName") });
            // So that the first key replaces the name that stands for a missing one.
            requestAnimationFrame(() => nameInput.current?.select());
          }}
        />
        <div className="grid min-w-0 content-start gap-6">
          {rule ? (
            <RuleForm
              rule={rule}
              position={neighbours.findIndex(({ id }) => id === rule.id) + 1}
              count={neighbours.length}
              nameRef={nameInput}
              onChange={(changed, typing) =>
                dispatch({ type: "change", rule: changed, typing: typing ?? null })
              }
              onMove={(by) => dispatch({ type: "move", rule, by })}
              onRemove={() => {
                dispatch({ type: "remove", rule });
                requestAnimationFrame(() => nameInput.current?.focus());
              }}
            />
          ) : (
            <Card>
              <p>{t("editor.empty")}</p>
            </Card>
          )}
          <YamlExchange
            document={
              problems.all.length === 0 ? (toDocument(state.current).document as RuleSet) : null
            }
            onImport={(ruleSet) => dispatch({ type: "import", ruleSet })}
          />
        </div>
      </div>
    </EditorContext>
  );
}
