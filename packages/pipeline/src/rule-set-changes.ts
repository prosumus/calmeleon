import {
  compareResults,
  parseRuleSet,
  runPipeline,
  unitPaths,
  type PipelineChanges,
  type PipelineResult,
  type RuleSetProblem,
} from "@calmeleon/core";
import type { Repositories, StoredRuleSet } from "@calmeleon/db";

import { loadInput } from "./load-input.ts";
import { countFailures, publishWithin, type PublishSummary } from "./publish-events.ts";

/** What would change if a version of the rules were used instead of the active one. */
export interface RuleSetPreview extends PipelineChanges {
  /** How many pairs of possible duplicates wait for an editor. */
  possibleDuplicates: { before: number; after: number };
  /** Rules of the version that cannot be used for some events. */
  failures: PublishSummary["failures"];
}

/** Runs a version of the rules on the stored events. Saves nothing. `null` if it does not exist. */
export async function previewRuleSet(
  repositories: Repositories,
  ruleSetId: string,
  now: Date,
): Promise<RuleSetPreview | null> {
  const version = await repositories.ruleSets.get(ruleSetId);
  if (!version) return null;
  const input = await loadInput(repositories, now);
  const run = (ruleSet: StoredRuleSet["document"]): PipelineResult =>
    runPipeline({ ...input, ruleSet });
  const [before, after] = [run(input.activeRuleSet), run(version.document)];
  return {
    ...compareResults(before, after),
    possibleDuplicates: {
      before: before.possibleDuplicates.length,
      after: after.possibleDuplicates.length,
    },
    failures: countFailures(after.failures),
  };
}

export type ActivationResult =
  | { status: "activated"; ruleSet: StoredRuleSet; published: PublishSummary }
  | { status: "not-found" }
  /** The version names units that have been deleted or moved since it was saved. */
  | { status: "invalid"; problems: RuleSetProblem[] };

/**
 * Puts a version into use, a new one or an older one, and builds the published events with it,
 * without fetching any source. Call it in a transaction, so that the rules in use and the events
 * always fit together.
 */
export async function activateRuleSet(
  repositories: Repositories,
  ruleSetId: string,
  now: Date,
): Promise<ActivationResult> {
  await repositories.events.lock();
  const version = await repositories.ruleSets.get(ruleSetId);
  if (!version) return { status: "not-found" };
  const units = unitPaths(await repositories.orgUnits.list()).keys();
  const check = parseRuleSet(version.document, { units });
  if (!check.ok) return { status: "invalid", problems: check.problems };

  const ruleSet = (await repositories.ruleSets.activate(ruleSetId, now))!;
  return { status: "activated", ruleSet, published: await publishWithin(repositories, now) };
}
