"use client";

import { Button, Input, Label, TextField } from "@heroui/react";
import { useTranslations } from "next-intl";
import { type ReactNode, useActionState } from "react";

import {
  changePasswordAction,
  logInAction,
  type LoginState,
  setPasswordAction,
  setUpAction,
} from "./actions.ts";
import { MAX_LENGTH, MIN_LENGTH } from "./new-password.ts";
import { FixedUsername, NewPasswordFields, PasswordField } from "./password-fields.tsx";

interface FormProps {
  action: (previous: LoginState, form: FormData) => Promise<LoginState>;
  /** Values sent along. */
  values?: Record<string, string>;
  submit: string;
  /** Shown once the action has succeeded, unless it leads to another page. */
  success?: string;
  children: ReactNode | ((state: LoginState) => ReactNode);
}

/** A form about the login: its fields, a button and what came of it. */
function Form({ action, values = {}, submit, success, children }: FormProps) {
  const t = useTranslations("login");
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="grid justify-items-start gap-4">
      {Object.entries(values).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {typeof children === "function" ? children(state) : children}
      {state.error && (
        <p role="alert" className="text-danger">
          {t(`errors.${state.error}`, { min: MIN_LENGTH, max: MAX_LENGTH })}
        </p>
      )}
      {state.isDone && success && <p role="status">{success}</p>}
      {/* No isPending: its announcement would stay behind on the next page, without a text. */}
      <Button type="submit">{submit}</Button>
    </form>
  );
}

/** The login with user name and password; leads to `next`. */
export function LoginForm({ next }: { next: string }) {
  const t = useTranslations("login");
  return (
    <Form action={logInAction} values={{ next }} submit={t("submit")}>
      {({ username = "" }) => (
        <>
          <TextField
            // Starts anew with what was entered, because forms are emptied after an action.
            key={username}
            name="username"
            defaultValue={username}
            isRequired
            autoComplete="username"
            className="w-full sm:w-80"
          >
            <Label>{t("username")}</Label>
            <Input autoCapitalize="none" spellCheck={false} />
          </TextField>
          <PasswordField name="password" label={t("password")} autoComplete="current-password" />
        </>
      )}
    </Form>
  );
}

/** The first login of all: sets the password of the given user with the setup code. */
export function SetupForm({ username, next }: { username: string; next: string }) {
  const t = useTranslations("login.setup");
  return (
    <Form action={setUpAction} values={{ next }} submit={t("submit")}>
      <PasswordField name="code" label={t("code")} autoComplete="off" hint={t("codeHint")} />
      <FixedUsername username={username} />
      <NewPasswordFields />
    </Form>
  );
}

/** Sets the password with the secret from a link. */
export function LinkForm({ username, secret }: { username: string; secret: string }) {
  const t = useTranslations("login.newPassword");
  return (
    <Form action={setPasswordAction} values={{ secret }} submit={t("submit")}>
      <FixedUsername username={username} />
      <NewPasswordFields />
    </Form>
  );
}

/** Changes the own password. */
export function ChangePasswordForm({ username }: { username: string }) {
  const t = useTranslations("login.change");
  return (
    <Form action={changePasswordAction} submit={t("submit")} success={t("done")}>
      <FixedUsername username={username} />
      <PasswordField name="current" label={t("current")} autoComplete="current-password" />
      <NewPasswordFields />
    </Form>
  );
}
