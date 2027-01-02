"use client";

import { Button } from "@heroui/react";
import { createReactDnDAdapter } from "@react-querybuilder/dnd/react-dnd";
import { QueryBuilderDnD } from "@react-querybuilder/dnd";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import * as ReactDnD from "react-dnd";
import * as Html5Backend from "react-dnd-html5-backend";
import * as TouchBackend from "react-dnd-touch-backend";
import {
  type ActionProps,
  type CombinatorSelectorProps,
  type ControlElementsProp,
  type DragHandleProps,
  type FieldSelectorProps,
  type FullField,
  move,
  type OperatorSelectorProps,
  QueryBuilder,
  type RuleGroupType,
  update,
  type ValueEditorProps,
} from "react-querybuilder";

import {
  combinators,
  type Group,
  operators,
  propertyTarget,
  resetChangedLines,
  subjects,
  typedLine,
} from "./conditions.ts";
import { Pick, TextControl } from "./controls.tsx";
import { type Option, useProblemsAt, useSurroundings } from "./editor-context.ts";
import { ExpressionField } from "./expression-field.tsx";
import { GripIcon, PlusIcon, RemoveIcon } from "./icons.tsx";

const dragAndDrop = createReactDnDAdapter({ ...ReactDnD, ...Html5Backend, ...TouchBackend });

// React Query Builder asks for its controls by name. They must be defined outside of the
// component, or every key would create new ones and the text field would lose the focus.
const controls: ControlElementsProp<FullField, string> = {
  combinatorSelector: CombinatorControl,
  fieldSelector: FieldControl,
  operatorSelector: OperatorControl,
  valueEditor: ValueControl,
  addRuleAction: AddButton,
  addGroupAction: AddButton,
  removeRuleAction: RemoveButton,
  removeGroupAction: RemoveButton,
  dragHandle: DragHandle as ControlElementsProp<FullField, string>["dragHandle"],
};

const classNames = {
  ruleGroup: "grid gap-3 rounded-2xl border border-border p-3",
  header: "flex flex-wrap items-start gap-2",
  body: "grid gap-3 empty:hidden",
  rule: "flex flex-wrap items-start gap-2",
  dragHandle: "cursor-grab",
  dndDragging: "opacity-50",
  dndOver: "border-b-2 border-accent",
};

interface ConditionEditorProps {
  value: Group;
  /** `typing` names the text in which somebody typed; see `EditorAction`. */
  onChange: (value: Group, typing: string | null) => void;
}

/** Edits the condition of one rule. */
export function ConditionEditor({ value, onChange }: ConditionEditorProps) {
  const t = useTranslations("admin.areas.rules");
  const lists = useMemo(() => {
    const named = (options: Option[]) => options.map((option) => ({ ...option, name: option.id }));
    const expression = named([{ id: "contains", label: t("fields.expression") }]);
    const comparisons = named(operators.map((id) => ({ id, label: t(`operators.${id}`) })));
    return {
      fields: named(subjects.map((id) => ({ id, label: t(`fields.${id}`) }))),
      combinators: named(combinators.map((id) => ({ id, label: t(`combinators.${id}`) }))),
      operatorsFor: (field: string) => (field === "expression" ? expression : comparisons),
      translations: {
        addRule: { label: t("condition.add"), title: t("condition.add") },
        addGroup: { label: t("condition.addGroup"), title: t("condition.addGroup") },
        removeRule: { title: t("condition.remove") },
        removeGroup: { title: t("condition.removeGroup") },
        fields: { title: t("condition.field") },
        operators: { title: t("condition.operator") },
        value: { title: t("condition.value") },
        combinators: { title: t("condition.combinator") },
        dragHandle: { title: t("condition.move") },
      },
    };
  }, [t]);

  return (
    <QueryBuilderDnD dnd={dragAndDrop}>
      <QueryBuilder
        query={value as RuleGroupType}
        onQueryChange={(query: RuleGroupType) => {
          const next = resetChangedLines(value, query as Group);
          // The library also reports changes that are none, for example after undoing.
          if (JSON.stringify(next) !== JSON.stringify(value))
            onChange(next, typedLine(value, next));
        }}
        enableMountQueryChange={false}
        fields={lists.fields}
        combinators={lists.combinators}
        getOperators={lists.operatorsFor}
        getDefaultValue={() => ""}
        resetOnFieldChange={false}
        addRuleToNewGroups
        controlElements={controls}
        controlClassnames={classNames}
        translations={lists.translations}
        accessibleDescriptionGenerator={({ path }) =>
          path.length === 0 ? t("condition.all") : t("condition.group")
        }
      />
    </QueryBuilderDnD>
  );
}

const toOptions = (options: readonly object[]) =>
  (options as { name: string; label: string }[]).map(({ name, label }) => ({ id: name, label }));

function CombinatorControl(props: CombinatorSelectorProps) {
  return (
    <Pick
      label={props.title ?? ""}
      className="basis-36 grow sm:max-w-64"
      value={props.value ?? null}
      options={toOptions(props.options)}
      problem={useProblemsAt(props.ruleGroup.id ?? "")}
      onChange={(id) => props.handleOnChange(id)}
    />
  );
}

function FieldControl({ rule, schema, ...props }: FieldSelectorProps) {
  const t = useTranslations("admin.areas.rules.condition");
  const id = rule.id ?? "";
  const problem = useProblemsAt(propertyTarget(id));
  return (
    <>
      <Pick
        label={props.title ?? ""}
        className="basis-36 grow sm:max-w-40"
        value={props.value ?? null}
        options={toOptions(props.options)}
        onChange={(field) => props.handleOnChange(field)}
      />
      {props.value === "property" && (
        <TextControl
          label={t("propertyName")}
          className="basis-36 grow sm:max-w-56"
          placeholder={t("propertyExample")}
          value={(rule as { property?: string }).property ?? ""}
          problem={problem}
          onChange={(name) => schema.dispatchQuery(update(schema.getQuery(), "property", name, id))}
        />
      )}
    </>
  );
}

function OperatorControl(props: OperatorSelectorProps) {
  if (props.field === "expression") return null;
  return (
    <Pick
      label={props.title ?? ""}
      className="basis-36 grow sm:max-w-44"
      value={props.value ?? null}
      options={toOptions(props.options)}
      onChange={(id) => props.handleOnChange(id)}
    />
  );
}

function ValueControl({ field, operator, rule, title, ...props }: ValueEditorProps) {
  const t = useTranslations("admin.areas.rules");
  const { sources } = useSurroundings();
  const problem = useProblemsAt(rule.id ?? "");
  const value = String(props.value ?? "");
  if (field === "expression") {
    return (
      <ExpressionField
        label={t("expression.condition")}
        value={value}
        onChange={(text) => props.handleOnChange(text)}
        problem={problem}
        result="condition"
      />
    );
  }
  if (operator === "exists" || operator === "missing") return null;
  if (field === "source" && operator === "equals") {
    return (
      <Pick
        label={t("fields.source")}
        className="basis-40 grow"
        placeholder={t("condition.chooseSource")}
        value={value || null}
        options={withCurrent(sources, value, t("unknownName", { name: value }))}
        problem={problem}
        onChange={(text) => props.handleOnChange(text)}
      />
    );
  }
  return (
    <TextControl
      label={title ?? ""}
      className="basis-40 grow"
      placeholder={t(operator === "matches" ? "condition.pattern" : "condition.text")}
      value={value}
      problem={problem}
      onChange={(text) => props.handleOnChange(text)}
    />
  );
}

/** The options, and the current value even if it does not exist any more. */
export const withCurrent = (options: readonly Option[], id: string, label: string) =>
  id === "" || options.some((option) => option.id === id) ? options : [...options, { id, label }];

function AddButton({ label, ...props }: ActionProps) {
  return (
    <Button size="sm" variant="tertiary" onPress={() => props.handleOnClick()}>
      <PlusIcon />
      {label}
    </Button>
  );
}

function RemoveButton({ title, ...props }: ActionProps) {
  return (
    <Button
      isIconOnly
      size="sm"
      variant="ghost"
      className="ml-auto"
      aria-label={title ?? ""}
      onPress={() => props.handleOnClick()}
    >
      <RemoveIcon />
    </Button>
  );
}

const handleId = (id: string | undefined) => `move-${id}`;

/** Dragged with the mouse or a finger, or moved with the arrow keys. */
function DragHandle({
  ref,
  title,
  className,
  ruleOrGroup: { id },
  schema,
  dragHandleAttributes,
}: DragHandleProps & { ref?: React.Ref<HTMLButtonElement> }) {
  return (
    <button
      type="button"
      {...dragHandleAttributes}
      ref={ref}
      id={handleId(id)}
      className={`${className} min-h-9 rounded-lg px-2 text-muted outline-focus focus-visible:outline-2`}
      aria-label={title}
      title={title}
      onKeyDown={(event) => {
        const direction = { ArrowUp: "up", ArrowDown: "down" }[event.key] as
          "up" | "down" | undefined;
        if (!direction || id === undefined) return;
        event.preventDefault();
        schema.dispatchQuery(move(schema.getQuery(), id, direction));
        // In its new place the handle may be a new element.
        requestAnimationFrame(() => document.getElementById(handleId(id))?.focus());
      }}
    >
      <GripIcon />
    </button>
  );
}
