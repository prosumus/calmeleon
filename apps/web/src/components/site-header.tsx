import { Link } from "@heroui/react";
import { useTranslations } from "next-intl";

export function SiteHeader() {
  const t = useTranslations("app");
  return (
    <header className="border-b border-border bg-surface">
      <div className="mx-auto flex min-h-16 max-w-7xl flex-wrap items-center justify-between gap-x-6 px-4">
        <span className="text-lg font-bold">{t("name")}</span>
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
