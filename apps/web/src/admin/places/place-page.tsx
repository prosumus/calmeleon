import { hasAddress } from "@calmeleon/core";
import { Link } from "@heroui/react";
import { useTranslations } from "next-intl";

import { PageHeader } from "../../components/page-header.tsx";
import { SelectField } from "../../components/select-field.tsx";
import type { PlaceDetails } from "../../server/places.ts";
import { AddressFields } from "../address/address-fields.tsx";
import { ContactFields } from "../address/contact-fields.tsx";
import { adminAreaPath } from "../areas.ts";
import { ChangeSection } from "../changes/change-section.tsx";
import { DeleteForm } from "../delete-form.tsx";
import { EditForm } from "../edit-form.tsx";
import { Section } from "../section.tsx";
import { TextInput } from "../text-input.tsx";
import { treeLabels } from "../unit-labels.ts";
import { deletePlaceAction, movePlaceAction, updatePlaceAction } from "./actions.ts";
import { NewPlacesForm } from "./new-places-form.tsx";
import { MAX_PLACE_TEXT } from "./place-options.ts";

/** One place, with what is inside of it and the forms to change it. */
export function PlacePage({
  place,
  places,
  kinds,
  kindsBelow,
  moveTo,
  changes,
  canLookUp,
}: PlaceDetails & { canLookUp: boolean }) {
  const t = useTranslations("admin.areas.places");
  const tForms = useTranslations("admin.forms");
  const labels = treeLabels(places);
  const children = places.filter(({ parentId }) => parentId === place.id);
  const targets = new Set(moveTo);
  const kind = t(`kinds.${place.kind}`);
  return (
    <>
      <PageHeader
        title={place.name}
        description={
          place.parentId === null
            ? kind
            : t("in", { kind, place: labels.get(place.parentId) ?? "" })
        }
      />
      <div className="grid gap-6">
        <Section title={t("edit.title")}>
          <EditForm
            action={updatePlaceAction}
            values={{ placeId: place.id, ...(kinds.length === 1 && { kind: place.kind }) }}
            submit={tForms("save")}
          >
            <TextInput
              label={t("name")}
              name="name"
              isRequired
              maxLength={MAX_PLACE_TEXT}
              defaultValue={place.name}
            />
            {kinds.length > 1 && (
              <SelectField
                label={t("kind")}
                name="kind"
                defaultValue={place.kind}
                options={kinds.map((id) => ({ id, label: t(`kinds.${id}`) }))}
              />
            )}
            <TextInput
              label={t("aliases")}
              hint={t("aliasesHint")}
              name="aliases"
              isLong
              defaultValue={place.aliases.join("\n")}
            />
            {hasAddress(place.kind) && (
              <AddressFields
                canLookUp={canLookUp}
                isStreetOnly
                address={place}
                label={t("address")}
                hint={t("addressHint")}
              />
            )}
            {hasAddress(place.kind) && <ContactFields contact={place} />}
          </EditForm>
        </Section>
        {kindsBelow.length > 0 && (
          <Section title={t("below.title")}>
            {children.length === 0 ? (
              <p>{t("below.empty")}</p>
            ) : (
              <ul className="grid gap-1">
                {children.map((child) => (
                  <li key={child.id} className="flex flex-wrap items-baseline gap-x-3">
                    <Link
                      href={`${adminAreaPath("places")}/${child.id}`}
                      className="min-h-8 break-words"
                    >
                      {child.name}
                    </Link>
                    <span className="text-muted">{t(`kinds.${child.kind}`)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        )}
        {kindsBelow.length > 0 && (
          <Section title={t("create.title")}>
            <NewPlacesForm parentId={place.id} kinds={kindsBelow} />
          </Section>
        )}
        {targets.size > 0 && (
          <Section title={t("move.title")}>
            <p>{t("move.description")}</p>
            <EditForm
              // The new place leaves the list, so the field has to start anew.
              key={place.parentId}
              action={movePlaceAction}
              values={{ placeId: place.id }}
              submit={t("move.submit")}
            >
              <SelectField
                label={t("move.target")}
                name="parentId"
                placeholder={t("choose")}
                options={[...labels]
                  .filter(([id]) => targets.has(id))
                  .map(([id, label]) => ({ id, label }))}
              />
            </EditForm>
          </Section>
        )}
        <ChangeSection changes={changes} />
        <Section title={t("delete.title")}>
          <p>{t("delete.description")}</p>
          <DeleteForm
            action={deletePlaceAction}
            id={place.id}
            name={place.name}
            submit={t("delete.submit")}
            description={t("delete.description")}
            confirm={t("delete.confirm")}
          />
        </Section>
      </div>
    </>
  );
}
