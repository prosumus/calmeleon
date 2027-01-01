"use client";

import { Button, Chip } from "@heroui/react";
import { useTranslations } from "next-intl";

import { type EditorRules, type Section, sections } from "./editor-rules.ts";
import { PlusIcon } from "./icons.tsx";

interface RuleListProps {
  rules: EditorRules["rules"];
  selectedId: string | undefined;
  faultyRules: ReadonlySet<string>;
  onSelect: (id: string) => void;
  onAdd: (section: Section) => void;
}

/** All rules by section, in the order in which they apply. */
export function RuleList({ rules, selectedId, faultyRules, onSelect, onAdd }: RuleListProps) {
  const t = useTranslations("admin.areas.rules");
  return (
    <nav aria-label={t("list.title")} className="grid content-start gap-5">
      {sections.map((section) => (
        <section key={section} aria-labelledby={`section-${section}`}>
          <h2 id={`section-${section}`} className="font-semibold">
            {t(`sections.${section}.title`)}
          </h2>
          <p className="text-sm text-muted">{t(`sections.${section}.hint`)}</p>
          <ol className="my-1 grid gap-1">
            {rules[section].map(({ id, name }) => (
              <li key={id}>
                <button
                  type="button"
                  aria-current={id === selectedId ? "true" : undefined}
                  className="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 py-1.5 text-start outline-focus hover:bg-default focus-visible:outline-2 aria-current:bg-surface aria-current:font-semibold aria-current:shadow-surface"
                  onClick={() => onSelect(id)}
                >
                  <span className="min-w-0 flex-1 break-words">{name || t("list.noName")}</span>
                  {faultyRules.has(id) && (
                    <Chip size="sm" color="danger">
                      {t("list.faulty")}
                    </Chip>
                  )}
                </button>
              </li>
            ))}
          </ol>
          <Button
            size="sm"
            variant="ghost"
            aria-label={t("list.addTo", { section: t(`sections.${section}.title`) })}
            onPress={() => onAdd(section)}
          >
            <PlusIcon />
            {t("list.add")}
          </Button>
        </section>
      ))}
    </nav>
  );
}
