"use client";

import { ComboBox, Description, FieldError, Input, Label, ListBox } from "@heroui/react";

/** ID of a place and its name with those of the places around it. */
export type PlaceChoice = readonly [id: string, label: string];

interface PlaceFieldProps {
  label: string;
  name: string;
  places: readonly PlaceChoice[];
  /** Empty for none. */
  defaultValue?: string;
  hint?: string;
  isRequired?: boolean;
}

/** The choice of one place among many, which can be searched. Sends its ID, or nothing. */
export function PlaceField({
  label,
  name,
  places,
  defaultValue = "",
  hint,
  isRequired = false,
}: PlaceFieldProps) {
  return (
    <ComboBox
      name={name}
      isRequired={isRequired}
      // Explains that nothing was found instead of closing.
      allowsEmptyCollection
      className="w-full max-w-2xl"
      defaultItems={places.map(([id, text]) => ({ id, text }))}
      defaultSelectedKey={defaultValue || null}
    >
      <Label>{label}</Label>
      <ComboBox.InputGroup>
        <Input />
        <ComboBox.Trigger />
      </ComboBox.InputGroup>
      {hint !== undefined && <Description>{hint}</Description>}
      <FieldError />
      <ComboBox.Popover>
        <ListBox>
          {({ id, text }: { id: string; text: string }) => (
            <ListBox.Item id={id} textValue={text}>
              {text}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          )}
        </ListBox>
      </ComboBox.Popover>
    </ComboBox>
  );
}
