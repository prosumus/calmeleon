"use client";

import { Description, Input, Label, TextField } from "@heroui/react";
import { useTranslations } from "next-intl";

/** The address of a calendar, ready to be copied. */
export function FeedLink({ url }: { url: string }) {
  const t = useTranslations("admin.areas.calendars.link");
  return (
    <TextField value={url} isReadOnly fullWidth>
      <Label>{t("label")}</Label>
      <Input className="font-mono" onFocus={(event) => event.currentTarget.select()} />
      <Description>{t("hint")}</Description>
    </TextField>
  );
}
