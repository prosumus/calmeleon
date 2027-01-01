"use client";

import { Description, FieldError, Input, Label, TextArea, TextField } from "@heroui/react";
import type { ComponentProps } from "react";

interface TextInputProps extends Pick<
  ComponentProps<typeof TextField>,
  "name" | "isRequired" | "defaultValue" | "maxLength" | "pattern" | "type" | "inputMode"
> {
  label: string;
  hint?: string;
  isLong?: boolean;
}

/** A text field with its label, a hint and the reason why its value was refused. */
export function TextInput({ label, hint, isLong = false, ...props }: TextInputProps) {
  return (
    <TextField {...props} className="w-full max-w-2xl">
      <Label>{label}</Label>
      {isLong ? <TextArea rows={3} /> : <Input />}
      {hint !== undefined && <Description>{hint}</Description>}
      <FieldError />
    </TextField>
  );
}
