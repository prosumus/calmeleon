import { DEFAULT_TIME_ZONE } from "@calmeleon/core";
import { getTranslations } from "next-intl/server";

import { areaPage } from "../../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../../src/admin/area-page.tsx";
import { SourceForm } from "../../../../src/admin/sources/source-form.tsx";
import { Notice } from "../../../../src/components/notice.tsx";
import { PageHeader } from "../../../../src/components/page-header.tsx";
import { listPlaceChoices } from "../../../../src/server/places.ts";
import { mayOmitUnit } from "../../../../src/server/sources.ts";
import { listUnitChoices } from "../../../../src/server/units.ts";

export const generateMetadata = areaMetadata("sources");

export default areaPage("sources", async ({ database, access }) => {
  const [t, units, places] = await Promise.all([
    getTranslations("admin.areas.sources"),
    listUnitChoices(database, access),
    listPlaceChoices(database, access),
  ]);
  return (
    <>
      <PageHeader title={t("add")} />
      {units.length === 0 && !mayOmitUnit(access) ? (
        <Notice>{t("noUnits")}</Notice>
      ) : (
        <SourceForm
          units={units}
          mayOmitUnit={mayOmitUnit(access)}
          places={places}
          defaultTimeZone={DEFAULT_TIME_ZONE}
        />
      )}
    </>
  );
});
