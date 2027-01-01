import type { Formats } from "next-intl";

/**
 * Named formats for dates and numbers, used as `format.dateTime(date, "date")` and in
 * messages as `{date, date, date}`. Add a format here rather than options at the call.
 */
export const formats = {
  dateTime: {
    /** 01.01.2027 */
    date: { day: "2-digit", month: "2-digit", year: "numeric" },
    /** Freitag, 1. Januar 2027 */
    fullDate: { weekday: "long", day: "numeric", month: "long", year: "numeric" },
    /** Januar 2027 */
    month: { month: "long", year: "numeric" },
    /** 18:30 */
    time: { hour: "2-digit", minute: "2-digit" },
    /** 01.01.2027, 18:30 */
    dateTime: {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    },
  },
  number: {
    /** 12.345 */
    integer: { maximumFractionDigits: 0 },
    /** 87 %, from 0.87 */
    percent: { style: "percent", maximumFractionDigits: 0 },
  },
} satisfies Formats;
