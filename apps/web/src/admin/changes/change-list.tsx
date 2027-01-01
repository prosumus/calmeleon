import { useTranslations } from "next-intl";

import type { Change } from "../../server/changes.ts";

interface ChangeListProps {
  changes: readonly Change[];
  /** For a list with changes to different objects. */
  showTarget?: boolean;
}

/** Who changed what, as the audit log has it. */
export function ChangeList({ changes, showTarget = false }: ChangeListProps) {
  const t = useTranslations("admin.changes");
  const tFields = useTranslations("admin.areas.sources.form");

  // The log can have actions and fields that this version does not know (any more).
  const action = (name: string) => {
    const key = `actions.${name}` as "actions.source.created";
    return t.has(key) ? t(key) : name;
  };
  const fields = ({ entry }: Change) =>
    entry.action === "source.updated"
      ? Object.keys((entry.details ?? {}) as object).map((name) =>
          tFields.has(name as "name") ? tFields(name as "name") : name,
        )
      : [];

  if (changes.length === 0) return <p>{t("empty")}</p>;
  return (
    <ul className="grid gap-3">
      {changes.map((change) => {
        const { entry, actor, target } = change;
        const changed = fields(change);
        return (
          <li key={entry.id}>
            <p className="break-words">
              {action(entry.action)}
              {showTarget && target !== null && <strong>{`: ${target}`}</strong>}
            </p>
            {changed.length > 0 && <p>{t("fields", { fields: changed.join(", ") })}</p>}
            <p className="text-muted">
              {t("by", { date: entry.createdAt, name: actor ?? t("unknownActor") })}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
