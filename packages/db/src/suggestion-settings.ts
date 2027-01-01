import type { Scalars } from "@prisma/orm-postgres/components/runtime";

import type { Models } from "../prisma/contract.d.ts";
import type { Queries } from "./client.ts";
import type { SuggestionKind } from "./suggestions.ts";

/** Whether people see a kind of suggestion, and how good it was at the last check. */
export type SuggestionSetting = Omit<
  Scalars<Models.public_SuggestionSetting>,
  "id" | "createdAt" | "updatedAt"
>;

/** What admins choose. */
export type SuggestionLimits = Pick<
  SuggestionSetting,
  "isEnabled" | "requiredDecisions" | "requiredPrecision"
>;

const defaults: Omit<SuggestionSetting, "kind"> = {
  isEnabled: true,
  requiredDecisions: 200,
  requiredPrecision: 0.9,
  checked: 0,
  right: 0,
  checkedAt: null,
};

export function createSuggestionSettingRepository(db: Queries) {
  const settings = db.orm.public.SuggestionSetting;
  const save = async (kind: SuggestionKind, changes: Partial<SuggestionSetting>) => {
    await settings.upsert({
      create: { kind, ...changes },
      update: changes,
      conflictOn: ["kind"],
    });
  };

  return {
    async get(kind: SuggestionKind): Promise<SuggestionSetting> {
      const row = await settings.first({ kind });
      if (!row) return { kind, ...defaults };
      const { isEnabled, requiredDecisions, requiredPrecision, checked, right, checkedAt } = row;
      return { kind, isEnabled, requiredDecisions, requiredPrecision, checked, right, checkedAt };
    },

    setLimits: (kind: SuggestionKind, limits: Partial<SuggestionLimits>): Promise<void> =>
      save(kind, limits),

    setQuality: (
      kind: SuggestionKind,
      quality: Pick<SuggestionSetting, "checked" | "right">,
      checkedAt: Date,
    ): Promise<void> => save(kind, { ...quality, checkedAt }),
  };
}

export type SuggestionSettingRepository = ReturnType<typeof createSuggestionSettingRepository>;
