"use client";

import { Description, Label, ListBox, Select } from "@heroui/react";

interface SelectFieldProps {
  label: string;
  name: string;
  options: readonly { id: string; label: string }[];
  placeholder?: string;
  defaultValue?: string;
  hint?: string;
}

/** A required choice from a list, for forms. */
export function SelectField({
  label,
  name,
  options,
  placeholder,
  defaultValue,
  hint,
}: SelectFieldProps) {
  return (
    <Select
      isRequired
      name={name}
      className="w-full sm:w-80"
      {...(placeholder === undefined ? {} : { placeholder })}
      {...(defaultValue === undefined ? {} : { defaultValue })}
    >
      <Label>{label}</Label>
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      {hint !== undefined && <Description>{hint}</Description>}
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
