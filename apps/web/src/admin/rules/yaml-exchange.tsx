"use client";

import {
  formatRuleSetYaml,
  parseRuleSetYaml,
  type RuleSet,
  type RuleSetProblem,
} from "@calmeleon/core/rules";
import { Button, Card } from "@heroui/react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { FileTrigger } from "react-aria-components";

import { useProblemText, useSurroundings } from "./editor-context.ts";

const MAX_FILE_SIZE = 4_000_000;
const MAX_SHOWN = 20;

interface YamlExchangeProps {
  /** The rules as they are now, or `null` if they are faulty and cannot be read back. */
  document: RuleSet | null;
  onImport: (ruleSet: RuleSet) => void;
}

/** Saves the rules to a YAML file, or replaces them with those from one. */
export function YamlExchange({ document, onImport }: YamlExchangeProps) {
  const t = useTranslations("admin.areas.rules");
  const toText = useProblemText();
  const { units } = useSurroundings();
  const [outcome, setOutcome] = useState<{ file: string; problems: RuleSetProblem[] } | null>(null);

  const read = async (file: File) => {
    // The parser limits the length, too, but only after the whole file is in memory.
    const text = file.size > MAX_FILE_SIZE ? null : await file.text();
    const result =
      text === null
        ? { ok: false as const, problems: [{ code: "too-long" as const, path: [], message: "" }] }
        : parseRuleSetYaml(text, { units: units.map(({ id }) => id) });
    if (result.ok) onImport(result.ruleSet);
    setOutcome({ file: file.name, problems: result.ok ? [] : result.problems });
  };

  return (
    <Card>
      <h2 className="text-lg font-semibold">{t("yaml.title")}</h2>
      <p className="text-muted">{t("yaml.description")}</p>
      <div className="flex flex-wrap gap-3">
        <Button
          variant="secondary"
          isDisabled={document === null}
          onPress={() => download(formatRuleSetYaml(document!), "calmeleon-rules.yaml")}
        >
          {t("yaml.export")}
        </Button>
        <FileTrigger
          acceptedFileTypes={[".yaml", ".yml"]}
          onSelect={(files) => {
            const file = files?.[0];
            if (file) void read(file);
          }}
        >
          <Button variant="secondary">{t("yaml.import")}</Button>
        </FileTrigger>
      </div>
      <div role="status">
        {outcome?.problems.length === 0 && <p>{t("yaml.imported", { file: outcome.file })}</p>}
        {outcome !== null && outcome.problems.length > 0 && (
          <>
            <p className="text-danger">{t("yaml.refused", { file: outcome.file })}</p>
            <ul className="list-disc pl-5">
              {outcome.problems.slice(0, MAX_SHOWN).map((problem, index) => (
                <li key={index}>
                  {problem.position
                    ? t("yaml.problem", { ...problem.position, problem: toText(problem) })
                    : toText(problem)}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Card>
  );
}

function download(text: string, name: string): void {
  const link = window.document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "application/yaml" }));
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}
