import type { PlaceKind } from "@calmeleon/core";
import { useTranslations } from "next-intl";

import { SelectField } from "../../components/select-field.tsx";
import { EditForm } from "../edit-form.tsx";
import { TextInput } from "../text-input.tsx";
import { createPlacesAction } from "./actions.ts";

interface NewPlacesFormProps {
  parentId: string;
  /** What can be added there. Without a choice the form does not ask. */
  kinds: readonly PlaceKind[];
}

/** Adds any number of places of one kind. */
export function NewPlacesForm({ parentId, kinds }: NewPlacesFormProps) {
  const t = useTranslations("admin.areas.places");
  const [only, ...others] = kinds;
  const isFixed = only !== undefined && others.length === 0;
  return (
    <EditForm
      action={createPlacesAction}
      values={{ parentId, ...(isFixed && { kind: only }) }}
      submit={t("create.submit")}
    >
      {!isFixed && (
        <SelectField
          label={t("kind")}
          name="kind"
          placeholder={t("choose")}
          options={kinds.map((id) => ({ id, label: t(`kinds.${id}`) }))}
        />
      )}
      <TextInput
        label={t("create.names")}
        hint={t("create.namesHint")}
        name="names"
        isLong
        isRequired
      />
    </EditForm>
  );
}
