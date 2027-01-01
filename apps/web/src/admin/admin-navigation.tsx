"use client";

import { Link } from "@heroui/react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { adminAreaPath, adminGroups, isInAdminArea } from "./areas.ts";

export function AdminNavigation() {
  const t = useTranslations("admin");
  const pathname = usePathname();

  return (
    <nav
      aria-label={t("navigation")}
      className="-mx-4 flex gap-1 overflow-x-auto px-4 py-1 lg:mx-0 lg:flex-col lg:gap-5 lg:overflow-visible lg:p-0"
    >
      {adminGroups.map((group) => (
        <section key={group.id} aria-labelledby={`admin-${group.id}`}>
          <h2
            id={`admin-${group.id}`}
            className="sr-only px-3 pb-1 text-sm font-semibold lg:not-sr-only"
          >
            {t(`groups.${group.id}`)}
          </h2>
          <ul className="flex gap-1 lg:flex-col">
            {group.areas.map((area) => (
              <li key={area}>
                <Link
                  href={adminAreaPath(area)}
                  aria-current={isInAdminArea(pathname, area) ? "page" : undefined}
                  className="flex min-h-11 items-center rounded-xl px-3 whitespace-nowrap no-underline hover:bg-default aria-[current=page]:bg-surface aria-[current=page]:font-semibold aria-[current=page]:shadow-surface"
                >
                  {t(`areas.${area}.title`)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </nav>
  );
}
