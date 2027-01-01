import { useTranslations } from "next-intl";

import { PageHeader } from "../../components/page-header.tsx";
import type { openRuleEditor } from "../../server/rule-sets.ts";
import { RuleEditor } from "./rule-editor.tsx";
import { VersionList } from "./version-list.tsx";

type Editor = NonNullable<Awaited<ReturnType<typeof openRuleEditor>>>;

interface RulesPageProps extends Omit<Editor, "units"> {
  /** Names of the units by path. */
  units: ReadonlyMap<string, string>;
}

/** The editor, and below it the saved versions. */
export function RulesPage({ base, versions, sources, units }: RulesPageProps) {
  const t = useTranslations("admin.areas.rules");
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <RuleEditor
        // Another version starts a new editor.
        key={base?.id}
        base={base && { id: base.id, version: base.version, status: base.status }}
        document={base?.document ?? { version: 1 }}
        units={Array.from(units, ([id, label]) => ({ id, label }))}
        sources={sources.map(({ slug, name }) => ({ id: slug, label: name }))}
      />
      <VersionList versions={versions} />
    </>
  );
}
