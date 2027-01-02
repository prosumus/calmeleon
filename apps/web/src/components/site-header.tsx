import { Link } from "@heroui/react";
import { useTranslations } from "next-intl";

import { Logo } from "../brand/logo.tsx";

export function SiteHeader() {
  const t = useTranslations("app");
  return (
    <header className="border-b border-border bg-surface">
      <div className="mx-auto flex min-h-16 max-w-7xl flex-wrap items-center justify-between gap-x-6 px-4">
        <Logo label={t("name")} className="h-9 w-auto" />
        <nav aria-label={t("navigation")}>
          <ul className="flex gap-6">
            <li>
              <Link href="/" className="min-h-11">
                {t("calendar")}
              </Link>
            </li>
            <li>
              <Link href="/admin" className="min-h-11">
                {t("admin")}
              </Link>
            </li>
          </ul>
        </nav>
      </div>
    </header>
  );
}
