"use client";

import { Button } from "@heroui/react";
import { useTranslations } from "next-intl";
import { useActionState } from "react";

import { activateAction } from "./actions.ts";
import { useProblemText } from "./editor-context.ts";

/** The button that puts a version into use, and the reasons if that is not possible. */
export function ActivateVersion({ ruleSetId }: { ruleSetId: string }) {
  const t = useTranslations("admin.areas.rules.activate");
  const tErrors = useTranslations("admin.actionErrors");
  const toText = useProblemText();
  const [state, action, isPending] = useActionState(activateAction, {});
  const problems = state.result ?? [];
  return (
    <form action={action} className="grid justify-items-start gap-3">
      <input type="hidden" name="ruleSetId" value={ruleSetId} />
      <p className="text-muted">{t("description")}</p>
      <Button type="submit" isPending={isPending}>
        {t("submit")}
      </Button>
      {(state.error !== undefined || problems.length > 0) && (
        <div role="alert" className="text-danger">
          <p>{state.error ? tErrors(state.error) : t("refused")}</p>
          <ul className="list-disc pl-5">
            {problems.map((problem, index) => (
              <li key={index}>{toText(problem)}</li>
            ))}
          </ul>
        </div>
      )}
    </form>
  );
}
