import {
  type Access,
  authorize,
  parseRuleSet,
  type RuleSetProblem,
  unitPaths,
} from "@calmeleon/core";
import type { Database, StoredRuleSet } from "@calmeleon/db";
import {
  activateRuleSet as activateVersion,
  type ActivationResult,
  previewRuleSet as previewVersion,
  type RuleSetPreview,
} from "@calmeleon/pipeline";

import { NotFoundError } from "./errors.ts";

/** All versions of the rules, newest first. */
export async function listRuleSets(database: Database, access: Access): Promise<StoredRuleSet[]> {
  authorize(access, "read", { type: "RuleSet" });
  return database.ruleSets.list();
}

export type SaveResult =
  { status: "saved"; ruleSet: StoredRuleSet } | { status: "invalid"; problems: RuleSetProblem[] };

/** Saves a document as a new version, if it is valid. It is not used before it is activated. */
export async function saveRuleSet(
  database: Database,
  access: Access,
  document: unknown,
): Promise<SaveResult> {
  authorize(access, "create", { type: "RuleSet" });
  return database.transaction(async ({ orgUnits, ruleSets, auditLog }) => {
    const result = parseRuleSet(document, { units: unitPaths(await orgUnits.list()).keys() });
    if (!result.ok) return { status: "invalid", problems: result.problems };
    const ruleSet = await ruleSets.createDraft(result.ruleSet, access.userId);
    await auditLog.record({
      actorId: access.userId,
      action: "rule-set.created",
      targetType: "RuleSet",
      targetId: ruleSet.id,
    });
    return { status: "saved", ruleSet };
  });
}

/** Shows what would change with a version of the rules. Saves nothing. */
export async function previewRuleSet(
  database: Database,
  access: Access,
  ruleSetId: string,
  now: Date,
): Promise<RuleSetPreview> {
  authorize(access, "read", { type: "RuleSet" });
  const preview = await previewVersion(database, ruleSetId, now);
  if (!preview) throw new NotFoundError("The rule set does not exist");
  return preview;
}

/** Puts a version into use, also an older one, and applies it to all events at once. */
export async function activateRuleSet(
  database: Database,
  access: Access,
  ruleSetId: string,
  now: Date,
): Promise<Exclude<ActivationResult, { status: "not-found" }>> {
  authorize(access, "update", { type: "RuleSet" });
  return database.transaction(async (repositories) => {
    const previous = await repositories.ruleSets.getActive();
    const result = await activateVersion(repositories, ruleSetId, now);
    if (result.status === "not-found") throw new NotFoundError("The rule set does not exist");
    if (result.status === "activated") {
      await repositories.auditLog.record({
        actorId: access.userId,
        action: "rule-set.activated",
        targetType: "RuleSet",
        targetId: ruleSetId,
        details: { previousId: previous?.id ?? null },
      });
    }
    return result;
  });
}
