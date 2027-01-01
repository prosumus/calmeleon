import type { PublishedEvent } from "@calmeleon/db";
import { Chip } from "@heroui/react";
import { useTranslations } from "next-intl";

/** What is special about an event. */
export function EventChips({ event }: { event: PublishedEvent }) {
  const t = useTranslations("admin.areas.events");
  return (
    <>
      {event.recurrence !== null && <Chip>{t("chips.series")}</Chip>}
      {event.seriesId !== null && <Chip>{t("chips.occurrence")}</Chip>}
      {event.status !== "confirmed" && <Chip color="warning">{t(`status.${event.status}`)}</Chip>}
      {event.visibility !== "public" && <Chip color="warning">{t("chips.notPublic")}</Chip>}
      {event.sourceValues !== null && <Chip color="accent">{t("chips.corrected")}</Chip>}
    </>
  );
}
