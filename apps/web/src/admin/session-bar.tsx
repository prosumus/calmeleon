import { Button, Link } from "@heroui/react";
import { useTranslations } from "next-intl";

/** Says who is logged in, and lets them change the password and log out. */
export function SessionBar({ name }: { name: string }) {
  const t = useTranslations("admin.session");
  return (
    <section
      aria-label={t("title")}
      className="mb-4 flex flex-wrap items-center justify-end gap-x-4 gap-y-2"
    >
      <span className="min-w-0 break-words text-muted">{t("user", { name })}</span>
      <Link href="/admin/password">{t("password")}</Link>
      <form method="post" action="/logout">
        <Button type="submit" variant="secondary" size="sm">
          {t("logout")}
        </Button>
      </form>
    </section>
  );
}
