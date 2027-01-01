import { Link } from "@heroui/react";
import { useTranslations } from "next-intl";

import { calendarPath, type ViewState } from "./view-state.ts";

const views = ["list", "month", "map"] as const;

/** Changes between list, month and map, and keeps the filter. */
export function ViewSwitch({ state }: { state: ViewState }) {
  const t = useTranslations("calendar.views");
  return (
    <nav aria-label={t("label")}>
      <ul className="flex gap-4">
        {views.map((view) => (
          <li key={view}>
            <Link
              href={calendarPath(state, { view, month: null, cursor: null })}
              aria-current={state.view === view ? "page" : undefined}
              className="min-h-11 aria-[current=page]:font-bold aria-[current=page]:underline"
            >
              {t(view)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
