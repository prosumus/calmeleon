import { prismaAdapter } from "@prisma/orm-better-auth";

import { type AddressQueryRepository, createAddressQueryRepository } from "./address-queries.ts";
import { createApiTokenRepository, type ApiTokenRepository } from "./api-tokens.ts";
import { createAuditLogRepository, type AuditLogRepository } from "./audit-log.ts";
import { createClient, type ClientOptions, type Queries } from "./client.ts";
import {
  createEventCorrectionRepository,
  type EventCorrectionRepository,
} from "./event-corrections.ts";
import {
  createEventEmbeddingRepository,
  type EventEmbeddingRepository,
} from "./event-embeddings.ts";
import { createEventRepository, type EventRepository } from "./events.ts";
import {
  createFeedOrganizerRepository,
  createFeedPlaceRepository,
  type FeedOrganizerRepository,
  type FeedPlaceRepository,
} from "./feed-records.ts";
import { createMatchDecisionRepository, type MatchDecisionRepository } from "./match-decisions.ts";
import {
  createEventOccurrenceRepository,
  type EventOccurrenceRepository,
} from "./event-occurrences.ts";
import { createOrgUnitRepository, type OrgUnitRepository } from "./org-units.ts";
import { createPasswordLinkRepository, type PasswordLinkRepository } from "./password-links.ts";
import { createPasswordRepository, type PasswordRepository } from "./passwords.ts";
import { createPlaceDecisionRepository, type PlaceDecisionRepository } from "./place-decisions.ts";
import { createPlaceRepository, type PlaceRepository } from "./places.ts";
import {
  createPossibleDuplicateRepository,
  type PossibleDuplicateRepository,
} from "./possible-duplicates.ts";
import { createPublicEventRepository, type PublicEventRepository } from "./public-events.ts";
import {
  createPublishedCalendarRepository,
  type PublishedCalendarRepository,
} from "./published-calendars.ts";
import { createRuleSetRepository, type RuleSetRepository } from "./rule-sets.ts";
import { createSessionRepository, type SessionRepository } from "./sessions.ts";
import { createSourceEventRepository, type SourceEventRepository } from "./source-events.ts";
import { createSourceRepository, type SourceRepository } from "./sources.ts";
import {
  createSuggestionSettingRepository,
  type SuggestionSettingRepository,
} from "./suggestion-settings.ts";
import { createSuggestionRepository, type SuggestionRepository } from "./suggestions.ts";
import { createSyncRunRepository, type SyncRunRepository } from "./sync-runs.ts";
import {
  createUnitMembershipRepository,
  type UnitMembershipRepository,
} from "./unit-memberships.ts";
import { createUserRepository, type UserRepository } from "./users.ts";

export interface Repositories {
  orgUnits: OrgUnitRepository;
  places: PlaceRepository;
  placeDecisions: PlaceDecisionRepository;
  addressQueries: AddressQueryRepository;
  feedPlaces: FeedPlaceRepository;
  feedOrganizers: FeedOrganizerRepository;
  sources: SourceRepository;
  sourceEvents: SourceEventRepository;
  events: EventRepository;
  eventEmbeddings: EventEmbeddingRepository;
  eventCorrections: EventCorrectionRepository;
  matchDecisions: MatchDecisionRepository;
  possibleDuplicates: PossibleDuplicateRepository;
  publicEvents: PublicEventRepository;
  publishedCalendars: PublishedCalendarRepository;
  ruleSets: RuleSetRepository;
  syncRuns: SyncRunRepository;
  eventOccurrences: EventOccurrenceRepository;
  suggestions: SuggestionRepository;
  suggestionSettings: SuggestionSettingRepository;
  users: UserRepository;
  passwords: PasswordRepository;
  passwordLinks: PasswordLinkRepository;
  sessions: SessionRepository;
  unitMemberships: UnitMembershipRepository;
  apiTokens: ApiTokenRepository;
  auditLog: AuditLogRepository;
}

export interface Database extends Repositories {
  /** Where Better Auth finds users and passwords and keeps sessions. Only the login in apps/web uses it. */
  authAdapter: ReturnType<typeof prismaAdapter>;
  /** Runs all writes of `work` or none. Use the repositories passed in, not the outer ones. */
  transaction<T>(work: (repositories: Repositories) => Promise<T>): Promise<T>;
  /** Waits for running queries and closes all connections. */
  close(): Promise<void>;
}

function createRepositories(db: Queries): Repositories {
  return {
    orgUnits: createOrgUnitRepository(db),
    places: createPlaceRepository(db),
    placeDecisions: createPlaceDecisionRepository(db),
    addressQueries: createAddressQueryRepository(db),
    feedPlaces: createFeedPlaceRepository(db),
    feedOrganizers: createFeedOrganizerRepository(db),
    sources: createSourceRepository(db),
    sourceEvents: createSourceEventRepository(db),
    events: createEventRepository(db),
    eventEmbeddings: createEventEmbeddingRepository(db),
    eventCorrections: createEventCorrectionRepository(db),
    matchDecisions: createMatchDecisionRepository(db),
    possibleDuplicates: createPossibleDuplicateRepository(db),
    publicEvents: createPublicEventRepository(db),
    publishedCalendars: createPublishedCalendarRepository(db),
    ruleSets: createRuleSetRepository(db),
    syncRuns: createSyncRunRepository(db),
    eventOccurrences: createEventOccurrenceRepository(db),
    suggestions: createSuggestionRepository(db),
    suggestionSettings: createSuggestionSettingRepository(db),
    users: createUserRepository(db),
    passwords: createPasswordRepository(db),
    passwordLinks: createPasswordLinkRepository(db),
    sessions: createSessionRepository(db),
    unitMemberships: createUnitMembershipRepository(db),
    apiTokens: createApiTokenRepository(db),
    auditLog: createAuditLogRepository(db),
  };
}

/** Opens the database. Create one per process; it connects on first use. */
export function openDatabase(options: ClientOptions): Database {
  const client = createClient(options);
  return {
    ...createRepositories(client),
    authAdapter: prismaAdapter(client),
    transaction: (work) => client.transaction((tx) => work(createRepositories(tx))),
    close: () => client.close(),
  };
}
