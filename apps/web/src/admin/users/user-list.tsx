import { Card, Chip, Link } from "@heroui/react";
import { useTranslations } from "next-intl";

import { PageHeader } from "../../components/page-header.tsx";
import type { UserWithRights } from "../../server/rights.ts";
import { adminAreaPath } from "../areas.ts";

interface UserListProps {
  users: readonly UserWithRights[];
  /** Names of the units by ID. */
  units: ReadonlyMap<string, string>;
}

export function UserList({ users, units }: UserListProps) {
  const t = useTranslations("admin.areas.users");
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <ul className="grid gap-3">
        {users.map(({ user, unitIds }) => (
          <li key={user.id}>
            <Card>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Link href={`${adminAreaPath("users")}/${user.id}`} className="font-semibold">
                  {user.name}
                </Link>
                <span className="break-all text-muted">{user.email}</span>
              </div>
              <p className="flex flex-wrap gap-2">
                {user.role === "admin" && <Chip color="accent">{t("admin")}</Chip>}
                {user.role !== "admin" && unitIds.length === 0 && (
                  <span className="text-muted">{t("noRights")}</span>
                )}
                {unitIds.map((unitId) => (
                  <Chip key={unitId}>{units.get(unitId)}</Chip>
                ))}
              </p>
            </Card>
          </li>
        ))}
      </ul>
    </>
  );
}
