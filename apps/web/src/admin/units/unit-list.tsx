import { Card, Link } from "@heroui/react";
import { useTranslations } from "next-intl";

import { PageHeader } from "../../components/page-header.tsx";
import { adminAreaPath } from "../areas.ts";
import { EditForm } from "../edit-form.tsx";
import { Section } from "../section.tsx";
import { createUnitAction } from "./actions.ts";
import { UnitNames } from "./unit-names.tsx";
import { TOP } from "./unit-options.ts";
import type { UnitNode } from "./unit-tree.ts";

/** The tree of units that the user may edit. */
export function UnitList({ tree, canCreate }: { tree: readonly UnitNode[]; canCreate: boolean }) {
  const t = useTranslations("admin.areas.units");
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <div className="grid gap-6">
        <Card>
          <h2 className="text-lg font-semibold">{t("tree")}</h2>
          {tree.length === 0 ? <p>{t("empty")}</p> : <Level nodes={tree} />}
        </Card>
        {canCreate && (
          <Section title={t("create.title")}>
            <EditForm
              action={createUnitAction}
              values={{ parentId: TOP }}
              submit={t("create.submit")}
            >
              <UnitNames />
            </EditForm>
          </Section>
        )}
      </div>
    </>
  );
}

function Level({ nodes }: { nodes: readonly UnitNode[] }) {
  return (
    <ul className="grid gap-1">
      {nodes.map(({ id, label, children }) => (
        <li key={id}>
          <Link href={`${adminAreaPath("units")}/${id}`} className="min-h-8 break-words">
            {label}
          </Link>
          {children.length > 0 && (
            <div className="ml-2 border-l border-border pl-4">
              <Level nodes={children} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
