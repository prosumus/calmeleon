import { DEFAULT_TIME_ZONE } from "@calmeleon/core";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { areaPage } from "../../../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../../../src/admin/area-page.tsx";
import { SourceForm } from "../../../../../src/admin/sources/source-form.tsx";
import { PageHeader } from "../../../../../src/components/page-header.tsx";
import { getSource } from "../../../../../src/server/sources.ts";
import { listUnitChoices } from "../../../../../src/server/units.ts";

export const generateMetadata = areaMetadata("sources");

export default areaPage(
  "sources",
  async ({ database, access }, { params }: { params: Promise<{ id: string }> }) => {
    const { id } = await params;
    const [t, source, units] = await Promise.all([
      getTranslations("admin.areas.sources.form"),
      z.uuid().safeParse(id).success ? getSource(database, access, id) : null,
      listUnitChoices(database, access),
    ]);
    if (!source) notFound();
    return (
      <>
        <PageHeader title={t("editTitle")} description={source.name} />
        <SourceForm source={source} units={units} defaultTimeZone={DEFAULT_TIME_ZONE} />
      </>
    );
  },
);
