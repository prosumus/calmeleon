import { createClient, type ClientOptions, type Queries } from "./client.ts";
import { createOrgUnitRepository, type OrgUnitRepository } from "./org-units.ts";
import { createRuleSetRepository, type RuleSetRepository } from "./rule-sets.ts";
import { createSourceEventRepository, type SourceEventRepository } from "./source-events.ts";
import { createSourceRepository, type SourceRepository } from "./sources.ts";
import { createSyncRunRepository, type SyncRunRepository } from "./sync-runs.ts";

export interface Repositories {
  orgUnits: OrgUnitRepository;
  sources: SourceRepository;
  sourceEvents: SourceEventRepository;
  ruleSets: RuleSetRepository;
  syncRuns: SyncRunRepository;
}

export interface Database extends Repositories {
  /** Runs all writes of `work` or none. Use the repositories passed in, not the outer ones. */
  transaction<T>(work: (repositories: Repositories) => Promise<T>): Promise<T>;
  /** Waits for running queries and closes all connections. */
  close(): Promise<void>;
}

function createRepositories(db: Queries): Repositories {
  return {
    orgUnits: createOrgUnitRepository(db),
    sources: createSourceRepository(db),
    sourceEvents: createSourceEventRepository(db),
    ruleSets: createRuleSetRepository(db),
    syncRuns: createSyncRunRepository(db),
  };
}

/** Opens the database. Create one per process; it connects on first use. */
export function openDatabase(options: ClientOptions): Database {
  const client = createClient(options);
  return {
    ...createRepositories(client),
    transaction: (work) => client.transaction((tx) => work(createRepositories(tx))),
    close: () => client.close(),
  };
}
