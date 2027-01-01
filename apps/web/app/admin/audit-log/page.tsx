import { Card } from "@heroui/react";
import { getTranslations } from "next-intl/server";

import { areaPage } from "../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../src/admin/area-page.tsx";
import { ChangeList } from "../../../src/admin/changes/change-list.tsx";
import { PageHeader } from "../../../src/components/page-header.tsx";
import { listChanges } from "../../../src/server/changes.ts";

export const generateMetadata = areaMetadata("audit-log");

export default areaPage("audit-log", async ({ database, access }) => {
  const [t, changes] = await Promise.all([
    getTranslations("admin.areas.audit-log"),
    listChanges(database, access),
  ]);
  return (
    <>
      <PageHeader title={t("title")} description={t("latest", { count: changes.length })} />
      <Card>
        <ChangeList changes={changes} showTarget />
      </Card>
    </>
  );
});
