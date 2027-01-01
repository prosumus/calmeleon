"use client";

import { Button } from "@heroui/react";
import { useTranslations } from "next-intl";
import { type ComponentProps, type ReactNode, useActionState } from "react";

import type { ActionState } from "./action.ts";

interface ActionFormProps {
  action: (previous: ActionState, form: FormData) => Promise<ActionState>;
  /** Values sent along, such as IDs. */
  values: Record<string, string>;
  submit: string;
  /** Says what the button is about, if `submit` alone does not. */
  submitLabel?: string;
  variant?: ComponentProps<typeof Button>["variant"];
  children?: ReactNode;
}

/** A form with one button that runs a server action and shows its error. */
export function ActionForm({
  action,
  values,
  submit,
  submitLabel,
  variant = "secondary",
  children,
}: ActionFormProps) {
  const t = useTranslations("admin.actionErrors");
  const [state, formAction, isPending] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-3">
      {Object.entries(values).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
      <Button type="submit" variant={variant} isPending={isPending} aria-label={submitLabel}>
        {submit}
      </Button>
      {state.error && (
        <p role="alert" className="w-full text-danger">
          {t(state.error)}
        </p>
      )}
    </form>
  );
}
