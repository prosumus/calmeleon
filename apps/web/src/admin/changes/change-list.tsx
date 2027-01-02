import { useTranslations } from "next-intl";

import type { Change } from "../../server/changes.ts";

interface ChangeListProps {
  changes: readonly Change[];
  /** For a list with changes to different objects. */
  showTarget?: boolean;
}

/** The pipeline records the UID from the feed with what it makes. */
const isAutomatic = ({ actorId, details }: Change["entry"]) =>
  actorId === null && "uid" in ((details ?? {}) as object);

/** Who changed what, as the audit log has it. */
export function ChangeList({ changes, showTarget = false }: ChangeListProps) {
  const t = useTranslations("admin.changes");
  const tSource = useTranslations("admin.areas.sources.form");
  const tCalendar = useTranslations("admin.areas.calendars.form");
  const tAddress = useTranslations("admin.address");
  const tPlace = useTranslations("admin.areas.places");
  const tEvent = useTranslations("admin.areas.events.fields");

  // The log can have actions and fields that this version does not know (any more).
  const action = (name: string) => {
    const key = `actions.${name}` as "actions.source.created";
    return t.has(key) ? t(key) : name;
  };
  const fields = ({ entry }: Change) => {
    const names = Object.keys((entry.details ?? {}) as object);
    if (entry.action === "source.updated") {
      return names.map((name) => (tSource.has(name as "name") ? tSource(name as "name") : name));
    }
    if (entry.action === "calendar.updated") {
      return names.map((name) =>
        tCalendar.has(name as "name") ? tCalendar(name as "name") : name,
      );
    }
    if (entry.action === "place.updated" || entry.action === "unit.address-changed") {
      // Both are one field in the form.
      const isPosition = (name: string) => name === "latitude" || name === "longitude";
      // Whether they are from Google is no field.
      const isField = (name: string) =>
        name !== "coordinatesFromGoogle" && name !== "googlePlaceId";
      const shown = new Set(
        names.filter(isField).map((name) => (isPosition(name) ? "coordinates" : name)),
      );
      return [...shown].map((name) => {
        if (tAddress.has(name as "address")) return tAddress(name as "address");
        return tPlace.has(name as "name") ? tPlace(name as "name") : name;
      });
    }
    if (entry.targetType === "Event") {
      return names.map((name) => (tEvent.has(name as "title") ? tEvent(name as "title") : name));
    }
    return [];
  };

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
              {t("by", {
                date: entry.createdAt,
                name: actor ?? t(isAutomatic(entry) ? "automatic" : "unknownActor"),
              })}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
