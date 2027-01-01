import type { ApiToken } from "@calmeleon/db";
import { Card, Chip } from "@heroui/react";
import { useTranslations } from "next-intl";

import { ActionForm } from "../action-form.tsx";
import { revokeTokenAction } from "./actions.ts";

interface TokenListProps {
  tokens: readonly ApiToken[];
  /** Names of the owners by ID, if the list has tokens of several users. */
  owners?: ReadonlyMap<string, string>;
  now: Date;
}

export function TokenList({ tokens, owners, now }: TokenListProps) {
  const t = useTranslations("admin.areas.api-tokens.list");
  return (
    <section className="grid gap-3">
      <h2 className="text-lg font-semibold">{t("title")}</h2>
      {tokens.length === 0 && <p>{t("empty")}</p>}
      <ul className="grid gap-3">
        {tokens.map(({ id, name, userId, createdAt, expiresAt, lastUsedAt, revokedAt }) => {
          const isExpired = expiresAt !== null && expiresAt <= now;
          return (
            <li key={id}>
              <Card>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="min-w-0 font-semibold break-words">{name}</h3>
                  {revokedAt ? (
                    <Chip>{t("revoked")}</Chip>
                  ) : isExpired ? (
                    <Chip>{t("expired")}</Chip>
                  ) : (
                    <ActionForm
                      action={revokeTokenAction}
                      values={{ tokenId: id }}
                      submit={t("revoke")}
                      submitLabel={t("revokeLabel", { name })}
                    />
                  )}
                </div>
                <p className="flex flex-wrap gap-x-4 text-muted">
                  {owners && <span>{t("owner", { name: owners.get(userId) ?? "" })}</span>}
                  <span>{t("createdAt", { date: createdAt })}</span>
                  <span>{expiresAt ? t("expiresAt", { date: expiresAt }) : t("neverExpires")}</span>
                  <span>{lastUsedAt ? t("lastUsedAt", { date: lastUsedAt }) : t("neverUsed")}</span>
                </p>
              </Card>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
