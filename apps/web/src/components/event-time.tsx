import type { EventTime as Time } from "@calmeleon/core";
import { useTranslations } from "next-intl";

import { eventTimes } from "./event-times.ts";

/** When an event takes place, in words. */
export function EventTime({ time }: { time: Time }) {
  const t = useTranslations("eventTime");
  const { key, start, end } = eventTimes(time);
  return t(key, { start, end });
}
