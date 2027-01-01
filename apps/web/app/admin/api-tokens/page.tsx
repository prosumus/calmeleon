import { getTranslations } from "next-intl/server";

import { CreateToken } from "../../../src/admin/api-tokens/create-token.tsx";
import { TokenList } from "../../../src/admin/api-tokens/token-list.tsx";
import { areaPage } from "../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../src/admin/area-page.tsx";
import { PageHeader } from "../../../src/components/page-header.tsx";
import { listApiTokens } from "../../../src/server/api-tokens.ts";

export const generateMetadata = areaMetadata("api-tokens");

export default areaPage("api-tokens", async ({ database, access }) => {
  const t = await getTranslations("admin.areas.api-tokens");
  const [tokens, users] = await Promise.all([
    listApiTokens(database, access),
    access.isAdmin ? database.users.list() : undefined,
  ]);
  const owners = users && new Map(users.map(({ id, name }) => [id, name]));
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <div className="grid gap-6">
        <CreateToken />
        <TokenList tokens={tokens} now={new Date()} {...(owners ? { owners } : {})} />
      </div>
    </>
  );
});
