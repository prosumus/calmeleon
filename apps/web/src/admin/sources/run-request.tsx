"use client";

import { Button } from "@heroui/react";
import { useTranslations } from "next-intl";
import { type ComponentProps, useActionState } from "react";

import type { ActionState } from "../action.ts";
import { AutoRefresh } from "../auto-refresh.tsx";

interface RunRequestProps {
  /** Returns the `lastRunId` that was sent, once the sync is queued. */
  action: (previous: ActionState<string>, form: FormData) => Promise<ActionState<string>>;
  values: Record<string, string>;
  /** The latest run on the page; empty if there was none. */
  lastRunId: string;
  submit: string;
  variant?: ComponentProps<typeof Button>["variant"];
}

/** A button that starts a sync, and shows the result as soon as it is there. */
export function RunRequest({
  action,
  values,
  lastRunId,
  submit,
  variant = "secondary",
}: RunRequestProps) {
  const t = useTranslations("admin");
  const [state, formAction, isPending] = useActionState(action, {});
  const isWaiting = state.result === lastRunId;
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-3">
      {Object.entries({ ...values, lastRunId }).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Button type="submit" variant={variant} isPending={isPending}>
        {submit}
      </Button>
      {isWaiting && <p role="status">{t("areas.sources.sync.requested")}</p>}
      {state.error && (
        <p role="alert" className="text-danger">
          {t(`actionErrors.${state.error}`)}
        </p>
      )}
      <AutoRefresh isActive={isWaiting} />
    </form>
  );
}
