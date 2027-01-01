import { Card } from "@heroui/react";
import { useTranslations } from "next-intl";

import { PageHeader } from "../../components/page-header.tsx";
import { SelectField } from "../../components/select-field.tsx";
import type { UserWithRights } from "../../server/rights.ts";
import { ActionForm } from "../action-form.tsx";
import {
  changeRoleAction,
  grantRightAction,
  setLockedAction,
  withdrawRightAction,
} from "./actions.ts";
import { ResetPassword } from "./password-link-form.tsx";

interface UserRightsProps extends UserWithRights {
  /** Names of all units by ID. */
  units: ReadonlyMap<string, string>;
  isSelf: boolean;
}

/** The units, the role and the access of one user, with forms to change them. */
export function UserRights({ user, hasPassword, unitIds, units, isSelf }: UserRightsProps) {
  const t = useTranslations("admin.areas.users");
  const isAdmin = user.role === "admin";
  const userId = user.id;
  const granted = [...units].filter(([id]) => unitIds.includes(id));
  const available = [...units].filter(([id]) => !unitIds.includes(id));
  return (
    <>
      <PageHeader title={user.name} description={user.username} />
      <div className="grid gap-6">
        <Card>
          <h2 className="text-lg font-semibold">{t("rights.title")}</h2>
          <p className="text-muted">
            {isAdmin ? t("rights.adminDescription") : t("rights.description")}
          </p>
          {granted.length === 0 ? (
            <p>{t("rights.empty")}</p>
          ) : (
            <ul className="grid gap-2">
              {granted.map(([unitId, unit]) => (
                <li key={unitId} className="flex flex-wrap items-center justify-between gap-2">
                  <span>{unit}</span>
                  <ActionForm
                    action={withdrawRightAction}
                    values={{ userId, unitId }}
                    submit={t("rights.withdraw")}
                    submitLabel={t("rights.withdrawLabel", { unit })}
                  />
                </li>
              ))}
            </ul>
          )}
          {available.length === 0 ? (
            <p className="text-muted">{t("rights.noUnits")}</p>
          ) : (
            <ActionForm
              action={grantRightAction}
              values={{ userId }}
              submit={t("rights.grant")}
              variant="primary"
            >
              <SelectField
                // A granted unit leaves the list, so the field has to start anew.
                key={unitIds.length}
                label={t("rights.unit")}
                name="unitId"
                placeholder={t("rights.choose")}
                options={available.map(([id, label]) => ({ id, label }))}
              />
            </ActionForm>
          )}
        </Card>
        <Card>
          <h2 className="text-lg font-semibold">{t("role.title")}</h2>
          <p className="text-muted">{t("role.description")}</p>
          {isSelf ? (
            <p>{t("role.own")}</p>
          ) : (
            <ActionForm
              action={changeRoleAction}
              values={{ userId, role: isAdmin ? "user" : "admin" }}
              submit={isAdmin ? t("role.demote") : t("role.promote")}
            />
          )}
        </Card>
        {!isSelf && (
          <>
            {!user.lockedAt && (
              <Card>
                <h2 className="text-lg font-semibold">{t("password.title")}</h2>
                <p className="text-muted">
                  {hasPassword ? t("password.description") : t("password.missing")}
                </p>
                <ResetPassword userId={userId} hasPassword={hasPassword} />
              </Card>
            )}
            <Card>
              <h2 className="text-lg font-semibold">{t("lock.title")}</h2>
              <p className="text-muted">
                {user.lockedAt ? t("lock.isLocked") : t("lock.description")}
              </p>
              <ActionForm
                action={setLockedAction}
                values={{ userId, isLocked: String(!user.lockedAt) }}
                submit={user.lockedAt ? t("lock.unlock") : t("lock.lock")}
              />
            </Card>
          </>
        )}
      </div>
    </>
  );
}
