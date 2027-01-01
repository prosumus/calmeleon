import { useTranslations } from "next-intl";

import type { Change } from "../../server/changes.ts";
import { Section } from "../section.tsx";
import { ChangeList } from "./change-list.tsx";

/** The part of a page that shows what happened to its object. */
export function ChangeSection({ changes }: { changes: readonly Change[] }) {
  const t = useTranslations("admin.changes");
  return (
    <Section title={t("title")}>
      <ChangeList changes={changes} />
    </Section>
  );
}
