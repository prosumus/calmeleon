import { Link } from "@heroui/react";
import { useTranslations } from "next-intl";

import { PageHeader } from "../../components/page-header.tsx";
import { SelectField } from "../../components/select-field.tsx";
import type { UnitDetails } from "../../server/units.ts";
import { AddressFields } from "../address/address-fields.tsx";
import { ContactFields } from "../address/contact-fields.tsx";
import { adminAreaPath } from "../areas.ts";
import { ChangeSection } from "../changes/change-section.tsx";
import { DeleteForm } from "../delete-form.tsx";
import { EditForm } from "../edit-form.tsx";
import { Section } from "../section.tsx";
import { unitLabels } from "../unit-labels.ts";
import {
  createUnitAction,
  deleteUnitAction,
  moveUnitAction,
  renameUnitAction,
  updateUnitAddressAction,
} from "./actions.ts";
import { UnitNames } from "./unit-names.tsx";
import { TOP } from "./unit-options.ts";

/** One unit, with the forms for what the user may do with it. */
export function UnitPage({
  unit,
  units,
  rights,
  changes,
  canLookUp,
}: UnitDetails & { canLookUp: boolean }) {
  const t = useTranslations("admin.areas.units");
  const tForms = useTranslations("admin.forms");
  const labels = unitLabels(units);
  const children = units.filter(({ parentId }) => parentId === unit.id);
  const targets = [
    ...(rights.moveTo.includes(null) ? [{ id: TOP, label: t("top") }] : []),
    ...[...labels]
      .filter(([id]) => rights.moveTo.includes(id))
      .map(([id, label]) => ({ id, label })),
  ];
  return (
    <>
      <PageHeader
        title={unit.name}
        description={
          unit.parentId === null ? t("top") : t("above", { unit: labels.get(unit.parentId) ?? "" })
        }
      />
      <div className="grid gap-6">
        <Section title={t("rename.title")}>
          <EditForm action={renameUnitAction} values={{ unitId: unit.id }} submit={tForms("save")}>
            <UnitNames unit={unit} />
          </EditForm>
        </Section>
        <Section title={t("address.title")}>
          <p>{t("address.description")}</p>
          <EditForm
            action={updateUnitAddressAction}
            values={{ unitId: unit.id }}
            submit={tForms("save")}
          >
            <AddressFields
              canLookUp={canLookUp}
              address={unit}
              label={t("address.label")}
              hint={t("address.hint")}
            />
            <ContactFields contact={unit} />
          </EditForm>
        </Section>
        <Section title={t("children.title")}>
          {children.length === 0 ? (
            <p>{t("children.empty")}</p>
          ) : (
            <ul className="grid gap-1">
              {children.map(({ id, name }) => (
                <li key={id}>
                  <Link href={`${adminAreaPath("units")}/${id}`} className="min-h-8 break-words">
                    {name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>
        {rights.extend && (
          <Section title={t("create.subTitle")}>
            <EditForm
              action={createUnitAction}
              values={{ parentId: unit.id }}
              submit={t("create.submit")}
            >
              <UnitNames />
            </EditForm>
          </Section>
        )}
        {targets.length > 0 && (
          <Section title={t("move.title")}>
            <p>{t("move.description")}</p>
            <EditForm
              // The new place leaves the list, so the field has to start anew.
              key={unit.parentId}
              action={moveUnitAction}
              values={{ unitId: unit.id }}
              submit={t("move.submit")}
            >
              <SelectField
                label={t("move.target")}
                name="parentId"
                placeholder={t("move.choose")}
                options={targets}
              />
            </EditForm>
          </Section>
        )}
        <ChangeSection changes={changes} />
        {rights.delete && (
          <Section title={t("delete.title")}>
            <p>{t("delete.description")}</p>
            <DeleteForm
              action={deleteUnitAction}
              id={unit.id}
              name={unit.name}
              submit={t("delete.submit")}
              description={t("delete.description")}
              confirm={t("delete.confirm")}
            />
          </Section>
        )}
      </div>
    </>
  );
}
