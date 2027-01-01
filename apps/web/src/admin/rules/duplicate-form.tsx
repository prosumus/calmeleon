"use client";

import { Checkbox, NumberField } from "@heroui/react";
import { useTranslations } from "next-intl";

import { Pick } from "./controls.tsx";
import { useProblemsAt } from "./editor-context.ts";
import { type RuleOf, targetOf } from "./editor-rules.ts";

type DuplicateRule = RuleOf<"duplicates">;
type Require = DuplicateRule["require"];
type Comparison = NonNullable<Require["title"]>;
type Similarity = Exclude<Comparison, "equal">;
type Part = keyof Require;

const exactParts = ["start", "uid"] as const;
/** Shown after the texts that they complete. */
const placeParts = ["place"] as const;
const similarParts = ["title", "location"] as const;
const verdicts = ["merge", "review", "distinct"] as const;
const kinds = ["any", "equal", "similar"] as const;
type Kind = (typeof kinds)[number];

const kindOf = (comparison: Comparison | undefined): Kind =>
  comparison === undefined ? "any" : comparison === "equal" ? "equal" : "similar";

/** Sets what is asked of one part of the two events, or leaves it out. */
export function withPart(
  require: Require,
  part: Part,
  comparison: Comparison | undefined,
): Require {
  if (comparison !== undefined) return { ...require, [part]: comparison };
  return Object.fromEntries(Object.entries(require).filter(([key]) => key !== part));
}

/** What a comparison starts with. Numbers must be equal, or "Kurs 1" would fit "Kurs 2". */
export const startOf = (kind: Kind): Comparison | undefined =>
  kind === "similar"
    ? { similarity: 0.9, numbers: "equal" }
    : kind === "equal"
      ? "equal"
      : undefined;

interface DuplicateFormProps {
  rule: DuplicateRule;
  onChange: (rule: DuplicateRule) => void;
}

/** Edits a rule that compares two events. */
export function DuplicateForm({ rule, onChange }: DuplicateFormProps) {
  const t = useTranslations("admin.areas.rules.duplicates");
  const problem = useProblemsAt(targetOf(rule, "require"));
  const { require, verdict } = rule;
  const set = (part: Part, comparison: Comparison | undefined) =>
    onChange({ ...rule, require: withPart(require, part, comparison) });
  const label = (id: Kind) => ({ id, label: t(`kinds.${id}`) });

  const exactLine = (part: (typeof exactParts | typeof placeParts)[number]) => (
    <PartLine key={part} name={t(`parts.${part}`)}>
      <Pick
        label={t("compare", { part: t(`parts.${part}`) })}
        className="w-44"
        value={kindOf(require[part])}
        options={[label("any"), label("equal")]}
        onChange={(kind) => set(part, startOf(kind))}
      />
    </PartLine>
  );

  return (
    <>
      <h3 className="font-semibold">{t("when")}</h3>
      <div className="grid gap-3 rounded-2xl border border-border p-3">
        {exactParts.map(exactLine)}
        {similarParts.map((part) => {
          const comparison = require[part];
          const name = t(`parts.${part}`);
          return (
            <PartLine key={part} name={name}>
              <Pick
                label={t("compare", { part: name })}
                className="w-44"
                value={kindOf(comparison)}
                options={kinds.map(label)}
                onChange={(kind) => set(part, startOf(kind))}
              />
              {typeof comparison === "object" && (
                <SimilarityFields
                  name={name}
                  value={comparison}
                  onChange={(changed) => set(part, changed)}
                />
              )}
            </PartLine>
          );
        })}
        {placeParts.map(exactLine)}
        {problem && <p className="text-sm text-danger">{problem}</p>}
      </div>
      <h3 className="font-semibold">{t("then")}</h3>
      <Pick
        label={t("verdict")}
        className="w-72 max-w-full"
        value={verdict}
        options={verdicts.map((id) => ({ id, label: t(`verdicts.${id}`) }))}
        onChange={(id) => onChange({ ...rule, verdict: id })}
      />
    </>
  );
}

function PartLine({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="w-24">{name}</span>
      {children}
    </div>
  );
}

interface SimilarityFieldsProps {
  name: string;
  value: Similarity;
  onChange: (value: Similarity) => void;
}

function SimilarityFields({ name, value, onChange }: SimilarityFieldsProps) {
  const t = useTranslations("admin.areas.rules.duplicates");
  return (
    <>
      <NumberField
        aria-label={t("similarity", { part: name })}
        variant="secondary"
        className="w-36"
        minValue={0.01}
        maxValue={1}
        formatOptions={{ style: "percent", maximumFractionDigits: 2 }}
        value={value.similarity}
        onChange={(similarity) => {
          // An emptied field gives NaN and goes back to the last value. A value with more digits
          // than the field shows must not change just because somebody passed through the field.
          if (Math.abs(similarity - value.similarity) > 0.00005) {
            onChange({ ...value, similarity });
          }
        }}
      >
        <NumberField.Group>
          <NumberField.DecrementButton />
          <NumberField.Input />
          <NumberField.IncrementButton />
        </NumberField.Group>
      </NumberField>
      <Checkbox
        isSelected={value.numbers === "equal"}
        onChange={(isEqual) =>
          onChange({
            similarity: value.similarity,
            ...(isEqual && { numbers: "equal" as const }),
          })
        }
      >
        <Checkbox.Content>
          <Checkbox.Control>
            <Checkbox.Indicator />
          </Checkbox.Control>
          {t("numbers")}
        </Checkbox.Content>
      </Checkbox>
    </>
  );
}
