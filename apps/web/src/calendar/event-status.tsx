import { Chip } from "@heroui/react";
import type { EventStatus } from "@calmeleon/core";
import { useTranslations } from "next-intl";

/** Says if an event does not or may not take place. */
export function EventStatusChip({ status }: { status: EventStatus }) {
  const t = useTranslations("calendar.status");
  if (status === "confirmed") return null;
  return <Chip color={status === "cancelled" ? "danger" : "default"}>{t(status)}</Chip>;
}
