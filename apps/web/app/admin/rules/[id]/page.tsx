import { notFound } from "next/navigation";

import { areaPage } from "../../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../../src/admin/area-page.tsx";
import { Preview } from "../../../../src/admin/rules/preview.tsx";
import { VersionPage } from "../../../../src/admin/rules/version-page.tsx";
import { unitPathLabels } from "../../../../src/admin/unit-labels.ts";
import type { Session } from "../../../../src/server/current-user.ts";
import { getRuleSet, previewRuleSet } from "../../../../src/server/rule-sets.ts";

export const generateMetadata = areaMetadata("rules");

interface Props {
  params: Promise<{ id: string }>;
}

export default areaPage("rules", async (session, { params }: Props) => {
  const version = await getRuleSet(session.database, session.access, (await params).id);
  if (!version) notFound();
  return <VersionPage version={version} preview={<PreviewOf {...session} id={version.id} />} />;
});

async function PreviewOf({ database, access, id }: Session & { id: string }) {
  const [preview, units] = await Promise.all([
    previewRuleSet(database, access, id, new Date()),
    database.orgUnits.list(),
  ]);
  return <Preview preview={preview} units={unitPathLabels(units)} />;
}
