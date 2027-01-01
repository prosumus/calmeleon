"use client";

import { FieldError, Input, ListBox, Select, TextField } from "@heroui/react";
import type { Ref } from "react";

import type { Option } from "./editor-context.ts";

interface ControlProps {
  /** Not visible, but read out. */
  label: string;
  className?: string | undefined;
  problem?: string | null;
}

interface PickProps<Id extends string> extends ControlProps {
  value: Id | null;
  options: readonly Option<Id>[];
  placeholder?: string;
  onChange: (id: Id) => void;
}

/** A choice from a list, without a visible label. */
export function Pick<Id extends string>({
  label,
  className = "",
  problem = null,
  value,
  options,
  placeholder,
  onChange,
}: PickProps<Id>) {
  return (
    <Select
      aria-label={label}
      variant="secondary"
      className={`min-w-36 ${className}`}
      value={value}
      isInvalid={problem !== null}
      onChange={(id) => {
        if (id !== null && id !== value) onChange(id as Id);
      }}
      {...(placeholder === undefined ? {} : { placeholder })}
    >
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <FieldError>{problem}</FieldError>
      <Select.Popover>
        <ListBox>
          {options.map((option) => (
            <ListBox.Item key={option.id} id={option.id} textValue={option.label}>
              {option.label}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}

interface TextControlProps extends ControlProps {
  value: string;
  placeholder?: string;
  onChange: (text: string) => void;
  ref?: Ref<HTMLInputElement>;
}

/** A text field without a visible label. */
export function TextControl({
  label,
  className = "",
  problem = null,
  value,
  placeholder,
  onChange,
  ref,
}: TextControlProps) {
  return (
    <TextField
      aria-label={label}
      variant="secondary"
      className={`min-w-0 ${className}`}
      value={value}
      onChange={onChange}
      isInvalid={problem !== null}
    >
      <Input ref={ref} autoComplete="off" placeholder={placeholder} />
      <FieldError>{problem}</FieldError>
    </TextField>
  );
}
