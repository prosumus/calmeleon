"use client";

import { Button, Form } from "@heroui/react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import type { ActionState } from "./action.ts";
import { useEditForm } from "./use-edit-form.ts";

interface EditFormProps {
  action: (previous: ActionState, form: FormData) => Promise<ActionState>;
  /** Values sent along, such as IDs. */
  values?: Record<string, string>;
  submit: string;
  children: ReactNode;
}

/** A form with fields that runs a server action and shows whether it worked. */
export function EditForm({ action, values = {}, submit, children }: EditFormProps) {
  const t = useTranslations("admin.forms");
  const { isDone, isPending, error, formProps } = useEditForm(action);
  return (
    <Form {...formProps} className="grid justify-items-start gap-4">
      {Object.entries(values).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" isPending={isPending}>
          {submit}
        </Button>
        {isDone && <p role="status">{t("saved")}</p>}
      </div>
    </Form>
  );
}
