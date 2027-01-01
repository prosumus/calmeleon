"use client";

import { Description, FieldError, Label, ListBox, Select } from "@heroui/react";

interface MultiSelectFieldProps {
  label: string;
  name: string;
  options: readonly { id: string; label: string }[];
  placeholder: string;
  defaultValue: readonly string[];
  hint?: string;
}

/** A choice of any number of entries, for forms. Each one is sent under the same name. */
export function MultiSelectField({
  label,
  name,
  options,
  placeholder,
  defaultValue,
  hint,
}: MultiSelectFieldProps) {
  return (
    <Select
      selectionMode="multiple"
      name={name}
      placeholder={placeholder}
      defaultValue={[...defaultValue]}
      className="w-full max-w-2xl"
    >
      <Label>{label}</Label>
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      {hint !== undefined && <Description>{hint}</Description>}
      <FieldError />
      <Select.Popover>
        <ListBox selectionMode="multiple">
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
