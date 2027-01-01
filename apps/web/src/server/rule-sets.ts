import {
  type Access,
  authorize,
  parseRuleSet,
  type RuleSetProblem,
  unitPaths,
} from "@calmeleon/core";
import type { Database, OrgUnit, Source, StoredRuleSet } from "@calmeleon/db";
import {
  activateRuleSet as activateVersion,
  type ActivationResult,
  previewRuleSet as previewVersion,
  type RuleSetPreview,
} from "@calmeleon/pipeline";
import { z } from "zod";

import { NotFoundError } from "./errors.ts";

/** All versions of the rules, newest first. */
export async function listRuleSets(database: Database, access: Access): Promise<StoredRuleSet[]> {
  authorize(access, "read", { type: "RuleSet" });
  return database.ruleSets.list();
}

/** One version, or `null` if there is none with this ID. */
export async function getRuleSet(
  database: Database,
  access: Access,
  id: unknown,
): Promise<StoredRuleSet | null> {
  authorize(access, "read", { type: "RuleSet" });
  const ruleSetId = z.uuid().safeParse(id);
  return ruleSetId.success ? database.ruleSets.get(ruleSetId.data) : null;
}

export interface RuleEditorData {
  /** The version to start from, or `null` if there is none yet. */
  base: StoredRuleSet | null;
  /** All versions, newest first. */
  versions: StoredRuleSet[];
  units: OrgUnit[];
  /** Only what rules need: the link of a source can contain a secret. */
  sources: Pick<Source, "slug" | "name">[];
}

/**
 * Everything the editor needs. Without `versionId`, it starts from the latest draft if that is
 * newer than the version in use, and else from that one. `null` if the version does not exist.
 */
export async function openRuleEditor(
  database: Database,
  access: Access,
  versionId?: unknown,
): Promise<RuleEditorData | null> {
  const versions = await listRuleSets(database, access);
  const base =
    versionId === undefined
      ? versions.find(({ status }) => status !== "archived")
      : versions.find(({ id }) => id === versionId);
  if (versionId !== undefined && !base) return null;
  const [units, sources] = await Promise.all([database.orgUnits.list(), database.sources.list()]);
  return {
    base: base ?? null,
    versions,
    units,
    sources: sources.map(({ slug, name }) => ({ slug, name })),
  };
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
