"use client";

import { Description, Input, Label, TextField } from "@heroui/react";
import { useTranslations } from "next-intl";

import { MAX_LENGTH, MIN_LENGTH } from "./new-password.ts";

/** A field that hides what is entered. */
export function PasswordField({
  name,
  label,
  autoComplete,
  hint,
}: {
  name: string;
  label: string;
  /** What password managers should do with it; "off" for anything that is no password. */
  autoComplete: "current-password" | "new-password" | "off";
  hint?: string;
}) {
  return (
    <TextField
      name={name}
      type="password"
      isRequired
      autoComplete={autoComplete}
      className="w-full sm:w-80"
    >
      <Label>{label}</Label>
      <Input />
      {hint && <Description>{hint}</Description>}
    </TextField>
  );
}

/** A user name that is already certain. Password managers store the password under it. */
export function FixedUsername({ username }: { username: string }) {
  const t = useTranslations("login");
  return (
    <TextField
      name="username"
      value={username}
      isReadOnly
      autoComplete="username"
      className="w-full sm:w-80"
    >
      <Label>{t("username")}</Label>
      <Input />
    </TextField>
  );
}

/** The two fields for a new password. */
export function NewPasswordFields() {
  const t = useTranslations("login.newPassword");
  return (
    <>
      <PasswordField
        name="password"
        label={t("password")}
        autoComplete="new-password"
        hint={t("hint", { min: MIN_LENGTH, max: MAX_LENGTH })}
      />
      <PasswordField name="repeat" label={t("repeat")} autoComplete="new-password" />
    </>
  );
}
