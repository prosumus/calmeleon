"use client";

import { Link } from "@heroui/react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";

import { adminAreaPath, adminGroups, isAreaOpen, isInAdminArea } from "./areas.ts";

/** The areas that are open to the user. */
export function AdminNavigation({ isAdmin }: { isAdmin: boolean }) {
  const t = useTranslations("admin");
  const pathname = usePathname();
  const navigation = useRef<HTMLElement>(null);

  // On small screens the areas are in one row that scrolls sideways.
  useEffect(() => {
    navigation.current
      ?.querySelector("[aria-current]")
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [pathname]);

  return (
    <nav
      ref={navigation}
      aria-label={t("navigation")}
      className="relative -mx-4 flex gap-1 overflow-x-auto px-4 py-1 lg:mx-0 lg:flex-col lg:gap-5 lg:overflow-visible lg:p-0"
    >
      {adminGroups.map((group) => (
        <section key={group.id} aria-labelledby={`admin-${group.id}`}>
          <h2
            id={`admin-${group.id}`}
            className="sr-only text-sm font-semibold lg:not-sr-only lg:px-3 lg:pb-1"
          >
            {t(`groups.${group.id}`)}
          </h2>
          <ul className="flex gap-1 lg:flex-col">
            {group.areas
              .filter((area) => isAreaOpen(area, { isAdmin }))
              .map((area) => (
                <li key={area}>
                  <Link
                    href={adminAreaPath(area)}
                    aria-current={isInAdminArea(pathname, area) ? "page" : undefined}
                    className="flex min-h-11 w-full items-center rounded-xl px-3 whitespace-nowrap no-underline hover:bg-default aria-[current=page]:bg-surface aria-[current=page]:font-semibold aria-[current=page]:shadow-surface"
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
