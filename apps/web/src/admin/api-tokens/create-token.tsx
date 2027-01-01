"use client";

import { Button, Card, Description, Input, Label, TextField } from "@heroui/react";
import { useTranslations } from "next-intl";
import { useActionState } from "react";

import { SelectField } from "../../components/select-field.tsx";
import { createTokenAction } from "./actions.ts";
import { UNLIMITED, validities } from "./validity.ts";

/** The form for a new token, and the token itself right after it was created. */
export function CreateToken() {
  const t = useTranslations("admin.areas.api-tokens");
  const tErrors = useTranslations("admin.actionErrors");
  const [state, formAction, isPending] = useActionState(createTokenAction, {});
  return (
    <>
      {state.result && (
        <Card role="status">
          <h2 className="text-lg font-semibold">{t("created.title")}</h2>
          <p>{t("created.description")}</p>
          <TextField value={state.result} isReadOnly fullWidth>
            <Label>{t("created.label")}</Label>
            <Input className="font-mono" onFocus={(event) => event.currentTarget.select()} />
          </TextField>
        </Card>
      )}
      <Card>
        <h2 className="text-lg font-semibold">{t("create.title")}</h2>
        <p className="text-muted">{t("create.description")}</p>
        <form action={formAction} className="grid justify-items-start gap-4">
          <TextField name="name" isRequired maxLength={100} className="w-full sm:w-80">
            <Label>{t("create.name")}</Label>
            <Input />
            <Description>{t("create.nameHint")}</Description>
          </TextField>
          <SelectField
            label={t("create.validity")}
            name="validity"
            defaultValue="365"
            options={validities.map((days) =>
              days === null
                ? { id: UNLIMITED, label: t("create.unlimited") }
                : { id: String(days), label: t("create.days", { days }) },
            )}
          />
          {state.error && (
            <p role="alert" className="text-danger">
              {tErrors(state.error)}
            </p>
          )}
          <Button type="submit" isPending={isPending}>
            {t("create.submit")}
          </Button>
        </form>
      </Card>
    </>
  );
}
