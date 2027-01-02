"use client";

import { conditionFields } from "@calmeleon/core/rules";
import { Button, Description, FieldError, TextArea, TextField } from "@heroui/react";
import { useTranslations } from "next-intl";
import { useRef } from "react";

import { type Option, useSurroundings } from "./editor-context.ts";

interface ExpressionFieldProps {
  label: string;
  value: string;
  onChange: (expression: string) => void;
  problem: string | null;
  /** What the expression has to give. */
  result: "condition" | "unit";
}

/** A text field for a CEL expression. Fields and units can be inserted with a click. */
export function ExpressionField({ label, value, onChange, problem, result }: ExpressionFieldProps) {
  const t = useTranslations("admin.areas.rules");
  const { units } = useSurroundings();
  const input = useRef<HTMLTextAreaElement>(null);

  const insert = (text: string) => {
    const { selectionStart, selectionEnd } = input.current!;
    onChange(value.slice(0, selectionStart) + text + value.slice(selectionEnd));
    const position = selectionStart + text.length;
    // The new text is in the field only after React has drawn it.
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(position, position);
    });
  };

  return (
    <div className="order-last grid min-w-0 flex-[1_1_100%] gap-2">
      <TextField
        aria-label={label}
        variant="secondary"
        value={value}
        onChange={onChange}
        isInvalid={problem !== null}
      >
        <TextArea
          ref={input}
          rows={Math.min(8, Math.max(2, value.split("\n").length))}
          spellCheck={false}
          autoCapitalize="off"
          className="font-mono"
        />
        {problem === null && <Description>{t(`expression.valid.${result}`)}</Description>}
        <FieldError>{problem}</FieldError>
      </TextField>
      <Insertions
        label={t("expression.insertField")}
        options={[
          ...conditionFields.map((field) => ({ id: field, label: t(`fields.${field}`) })),
          { id: 'property("X-SCRATCH")', label: t("fields.property") },
        ]}
        onInsert={insert}
      />
      {result === "unit" && (
        <Insertions
          label={t("expression.insertUnit")}
          options={units}
          onInsert={(path) => insert(JSON.stringify(path))}
        />
      )}
    </div>
  );
}

interface InsertionsProps {
  label: string;
  options: readonly Option[];
  onInsert: (id: string) => void;
}

function Insertions({ label, options, onInsert }: InsertionsProps) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex max-h-40 flex-wrap items-center gap-2 overflow-y-auto p-1"
    >
      <span className="text-sm text-muted">{label}</span>
      {options.map((option) => (
        <Button key={option.id} size="sm" variant="outline" onPress={() => onInsert(option.id)}>
          {option.label}
        </Button>
      ))}
    </div>
  );
}
