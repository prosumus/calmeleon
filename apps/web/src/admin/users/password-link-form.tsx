"use client";

import { Button, Card, Description, Input, Label, TextField } from "@heroui/react";
import { useTranslations } from "next-intl";
import { type ReactNode, useActionState } from "react";

import type { ActionState } from "../action.ts";
import { createUserAction, resetPasswordAction } from "./actions.ts";

/** A form whose result is a link that is shown only this once. */
function LinkResultForm({
  action,
  submit,
  children,
}: {
  action: (previous: ActionState<string>, form: FormData) => Promise<ActionState<string>>;
  submit: string;
  children: ReactNode;
}) {
  const t = useTranslations("admin.areas.users.link");
  const tErrors = useTranslations("admin.actionErrors");
  const [state, formAction, isPending] = useActionState(action, {});
  return (
    <>
      <form action={formAction} className="grid justify-items-start gap-4">
        {children}
        {state.error && (
          <p role="alert" className="text-danger">
            {tErrors(state.error)}
          </p>
        )}
        <Button type="submit" variant="secondary" isPending={isPending}>
          {submit}
        </Button>
      </form>
      {state.result && (
        <div role="status" className="grid gap-2">
          <p>{t("description")}</p>
          <TextField value={state.result} isReadOnly fullWidth>
            <Label>{t("label")}</Label>
            <Input className="font-mono" onFocus={(event) => event.currentTarget.select()} />
          </TextField>
        </div>
      )}
    </>
  );
}

/** Creates a user. They choose their password themselves, with the link. */
export function CreateUser() {
  const t = useTranslations("admin.areas.users.create");
  return (
    <Card>
      <h2 className="text-lg font-semibold">{t("title")}</h2>
      <LinkResultForm action={createUserAction} submit={t("submit")}>
        <TextField name="name" isRequired maxLength={100} className="w-full sm:w-80">
          <Label>{t("name")}</Label>
          <Input />
        </TextField>
        <TextField name="username" isRequired maxLength={30} className="w-full sm:w-80">
          <Label>{t("username")}</Label>
          <Input autoCapitalize="none" autoComplete="off" spellCheck={false} />
          <Description>{t("usernameHint")}</Description>
        </TextField>
      </LinkResultForm>
    </Card>
  );
}

/** Takes the password of a user away and makes a link for a new one. */
export function ResetPassword({ userId, hasPassword }: { userId: string; hasPassword: boolean }) {
  const t = useTranslations("admin.areas.users.password");
  return (
    <LinkResultForm action={resetPasswordAction} submit={hasPassword ? t("reset") : t("newLink")}>
      <input type="hidden" name="userId" value={userId} />
    </LinkResultForm>
  );
}
