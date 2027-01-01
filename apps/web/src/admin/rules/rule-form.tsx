"use client";

import { formatRuleSetYaml, type RuleSet } from "@calmeleon/core/rules";
import { Button, Card } from "@heroui/react";
import { useTranslations } from "next-intl";
import { type Ref, useRef } from "react";

import { ConditionEditor } from "./condition-editor.tsx";
import { TextControl } from "./controls.tsx";
import { DuplicateForm } from "./duplicate-form.tsx";
import { useProblemsAt } from "./editor-context.ts";
import { type EditorRule, targetOf, toDocument } from "./editor-rules.ts";
import { DownIcon, UpIcon } from "./icons.tsx";
import { RuleAction } from "./rule-action.tsx";

interface RuleFormProps {
  rule: EditorRule;
  /** Position in the section, counted from 1. */
  position: number;
  /** How many rules the section has. */
  count: number;
  nameRef: Ref<HTMLInputElement>;
  onChange: (rule: EditorRule, typing?: string | null) => void;
  onMove: (by: 1 | -1) => void;
  onRemove: () => void;
}

/** Edits one rule. */
export function RuleForm(props: RuleFormProps) {
  const { rule, position, count, nameRef, onChange, onMove, onRemove } = props;
  const t = useTranslations("admin.areas.rules");
  const problem = useProblemsAt(rule.id);
  const up = useRef<HTMLButtonElement>(null);
  const down = useRef<HTMLButtonElement>(null);
  const move = (by: 1 | -1) => {
    onMove(by);
    // At the end of the list the button is disabled and would lose the focus.
    if (position + by === 1) requestAnimationFrame(() => down.current?.focus());
    if (position + by === count) requestAnimationFrame(() => up.current?.focus());
  };

  return (
    <Card role="region" aria-label={t("rule.title")}>
      <div className="flex flex-wrap items-start gap-2">
        <TextControl
          ref={nameRef}
          label={t("rule.name")}
          className="grow basis-60 font-semibold"
          value={rule.name}
          problem={useProblemsAt(targetOf(rule, "name"))}
          onChange={(name) => onChange({ ...rule, name }, targetOf(rule, "name"))}
        />
        <Button
          ref={up}
          isIconOnly
          variant="ghost"
          aria-label={t("rule.up")}
          isDisabled={position === 1}
          onPress={() => move(-1)}
        >
          <UpIcon />
        </Button>
        <Button
          ref={down}
          isIconOnly
          variant="ghost"
          aria-label={t("rule.down")}
          isDisabled={position === count}
          onPress={() => move(1)}
        >
          <DownIcon />
        </Button>
        <Button variant="danger-soft" onPress={onRemove}>
          {t("rule.remove")}
        </Button>
      </div>
      <p role="status" className="text-sm text-muted">
        {t("rule.position", { section: t(`sections.${rule.section}.title`), position, count })}
      </p>
      {problem && <p className="text-danger">{problem}</p>}
      {rule.section === "duplicates" ? (
        <DuplicateForm rule={rule} onChange={onChange} />
      ) : (
        <>
          <h3 className="font-semibold">{t("rule.when")}</h3>
          <ConditionEditor
            key={rule.id}
            value={rule.when}
            onChange={(when, typing) => onChange({ ...rule, when }, typing)}
          />
          <h3 className="font-semibold">{t("rule.then")}</h3>
          <RuleAction rule={rule} onChange={onChange} />
        </>
      )}
      <details>
        <summary className="w-fit cursor-pointer text-muted">{t("rule.source")}</summary>
        <pre className="mt-2 overflow-x-auto rounded-xl bg-default p-3 text-sm" tabIndex={0}>
          {toYaml(rule)}
        </pre>
      </details>
    </Card>
  );
}

function toYaml(rule: EditorRule): string {
  const rules = {
    filter: [],
    transform: [],
    organiser: [],
    duplicates: [],
    [rule.section]: [rule],
  };
  const document = { ...toDocument({ rules, present: [] }).document, version: undefined };
  return formatRuleSetYaml(document as unknown as RuleSet);
}
