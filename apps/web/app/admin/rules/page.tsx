import { notFound } from "next/navigation";

import { areaPage } from "../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../src/admin/area-page.tsx";
import { RulesPage } from "../../../src/admin/rules/rules-page.tsx";
import { unitPathLabels } from "../../../src/admin/unit-labels.ts";
import { openRuleEditor } from "../../../src/server/rule-sets.ts";

export const generateMetadata = areaMetadata("rules");

interface Props {
  searchParams: Promise<{ version?: string | string[] }>;
}

export default areaPage("rules", async ({ database, access }, { searchParams }: Props) => {
  const { version } = await searchParams;
  const editor = await openRuleEditor(database, access, version);
  if (!editor) notFound();
  return <RulesPage {...editor} units={unitPathLabels(editor.units)} />;
});
