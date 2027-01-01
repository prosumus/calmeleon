import type { CorrectableValues, CorrectionField } from "@calmeleon/core";
import { useTranslations } from "next-intl";

import { EventTime } from "../../components/event-time.tsx";

interface FieldValueProps {
  field: CorrectionField;
  /** A value of this field. */
  value: unknown;
  /** Names of the units by ID. */
  units: ReadonlyMap<string, string>;
  /** Names of the places by ID. */
  places: ReadonlyMap<string, string>;
}

/** The value of one field, as people read it. */
export function FieldValue({ field, value, units, places }: FieldValueProps) {
  const t = useTranslations("admin.areas.events");
  const known = { [field]: value } as Partial<CorrectableValues>;
  if (known.time) return <EventTime time={known.time} />;
  if (known.status) return t(`status.${known.status}`);
  if (known.visibility) return t(`visibility.${known.visibility}`);
  if (field === "unitId") return units.get(known.unitId ?? "") ?? t("noUnit");
  if (field === "placeId") return places.get(known.placeId ?? "") ?? t("noPlace");
  const text = known.categories ? known.categories.join(", ") : (value as string | null);
  return text ? <span className="whitespace-pre-line">{text}</span> : t("nothing");
}
