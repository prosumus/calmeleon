"use client";

import { transformFields } from "@calmeleon/core/rules";
import { Button } from "@heroui/react";
import { useTranslations } from "next-intl";

import { withCurrent } from "./condition-editor.tsx";
import { Pick, TextControl } from "./controls.tsx";
import { useProblemsAt, useSurroundings } from "./editor-context.ts";
import { type Change, newChange, type RuleOf, targetOf, type UnitChoice } from "./editor-rules.ts";
import { ExpressionField } from "./expression-field.tsx";
import { PlusIcon, RemoveIcon } from "./icons.tsx";

interface ActionProps<Rule> {
  rule: Rule;
  /** `typing` names the text in which somebody typed; see `EditorAction`. */
  onChange: (rule: Rule, typing?: string) => void;
}

/** What a rule does when its condition applies. */
export function RuleAction({
  rule,
  onChange,
}: ActionProps<RuleOf<"filter"> | RuleOf<"transform"> | RuleOf<"organiser">>) {
  const t = useTranslations("admin.areas.rules.action");
  switch (rule.section) {
    case "filter":
      return <p>{t("drop")}</p>;
    case "transform":
      return <Changes rule={rule} onChange={onChange} />;
    case "organiser":
      return <UnitAction rule={rule} onChange={onChange} />;
  }
}

function Changes({ rule, onChange }: ActionProps<RuleOf<"transform">>) {
  const t = useTranslations("admin.areas.rules.action");
  const problem = useProblemsAt(targetOf(rule, "set"));
  const { changes } = rule;
  const added = newChange(`${rule.id}.set.${nextPosition(changes)}`, changes);
  return (
    <div className="grid w-full justify-items-start gap-3">
      {changes.map((change) => (
        <ChangeLine
          key={change.id}
          change={change}
          taken={changes.map(({ field }) => field)}
          onChange={(changed, typing) =>
            onChange(
              { ...rule, changes: changes.map((old) => (old === change ? changed : old)) },
              typing,
            )
          }
          onRemove={() =>
            onChange({ ...rule, changes: changes.filter((other) => other !== change) })
          }
        />
      ))}
      {problem && <p className="text-sm text-danger">{problem}</p>}
      {added && (
        <Button
          size="sm"
          variant="tertiary"
          onPress={() => onChange({ ...rule, changes: [...changes, added] })}
        >
          <PlusIcon />
          {t("addChange")}
        </Button>
      )}
    </div>
  );
}

const nextPosition = (changes: readonly Change[]) =>
  Math.max(-1, ...changes.map(({ id }) => Number(id.split(".").at(-1)))) + 1;

interface ChangeLineProps {
  change: Change;
  taken: readonly Change["field"][];
  onChange: (change: Change, typing?: string) => void;
  onRemove: () => void;
}

function ChangeLine({ change, taken, onChange, onRemove }: ChangeLineProps) {
  const t = useTranslations("admin.areas.rules");
  const free = transformFields.filter((field) => field === change.field || !taken.includes(field));
  return (
    <div className="flex w-full flex-wrap items-start gap-2">
      <Pick
        label={t("action.field")}
        className="w-44"
        value={change.field}
        options={free.map((id) => ({ id, label: t(`fields.${id}`) }))}
        onChange={(field) => onChange({ ...change, field })}
      />
      <TextControl
        label={t("action.replace")}
        placeholder={t("action.replaceHint")}
        className="w-48 max-w-full grow"
        value={change.replace}
        problem={useProblemsAt(change.id)}
        onChange={(replace) => onChange({ ...change, replace }, `${change.id}.replace`)}
      />
      <span className="py-2">{t("action.by")}</span>
      <TextControl
        label={t("action.with")}
        placeholder={t("action.withHint")}
        className="w-48 max-w-full grow"
        value={change.with}
        onChange={(text) => onChange({ ...change, with: text }, `${change.id}.with`)}
      />
      <Button
        isIconOnly
        size="sm"
        variant="ghost"
        aria-label={t("action.removeChange")}
        onPress={onRemove}
      >
        <RemoveIcon />
      </Button>
    </div>
  );
}

const unitKinds = ["fixed", "expression"] as const;

function UnitAction({ rule, onChange }: ActionProps<RuleOf<"organiser">>) {
  const t = useTranslations("admin.areas.rules");
  const { units } = useSurroundings();
  const problem = useProblemsAt(targetOf(rule, "unit"));
  const { unit } = rule;
  const set = (choice: UnitChoice, typing?: string) => onChange({ ...rule, unit: choice }, typing);
  return (
    <div className="flex w-full flex-wrap items-start gap-2">
      <Pick
        label={t("action.unitKind")}
        className="w-64 max-w-full"
        value={unit.kind}
        options={unitKinds.map((id) => ({ id, label: t(`action.unitKinds.${id}`) }))}
        onChange={(kind) => set(otherKind(unit, kind))}
      />
      {unit.kind === "fixed" ? (
        <Pick
          label={t("action.unit")}
          className="w-72 max-w-full grow"
          placeholder={t("action.chooseUnit")}
          value={unit.path || null}
          options={withCurrent(units, unit.path, t("unknownName", { name: unit.path }))}
          problem={problem}
          onChange={(path) => set({ kind: "fixed", path })}
        />
      ) : (
        <ExpressionField
          label={t("expression.unit")}
          value={unit.expression}
          onChange={(expression) => set({ kind: "expression", expression }, targetOf(rule, "unit"))}
          problem={problem}
          result="unit"
        />
      )}
    </div>
  );
}

/** Keeps the unit if it can be written the other way, too. */
export function otherKind(unit: UnitChoice, kind: UnitChoice["kind"]): UnitChoice {
  if (unit.kind === kind) return unit;
  if (unit.kind === "fixed") {
    return { kind: "expression", expression: unit.path && JSON.stringify(unit.path) };
  }
  return { kind: "fixed", path: /^\s*"([^"\\]*)"\s*$/.exec(unit.expression)?.[1] ?? "" };
}
