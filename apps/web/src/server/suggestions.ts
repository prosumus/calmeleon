import { type Access, authorize, isAllowed } from "@calmeleon/core";
import type {
  Database,
  PublishedEvent,
  Suggestion,
  SuggestionLimits,
  SuggestionSetting,
} from "@calmeleon/db";
import { isGoodEnough } from "@calmeleon/ml";

import { NotFoundError } from "./errors.ts";
import { correctWithin } from "./events.ts";

/** The kinds that are accepted here. Duplicates have their own list. */
const labelKinds = ["unit", "category"] as const;
export type LabelKind = (typeof labelKinds)[number];

/** All kinds that admins can switch off. */
export const suggestionKinds = [...labelKinds, "duplicate"] as const;

export interface SuggestedLabel {
  id: string;
  kind: LabelKind;
  /** ID of the unit, or the category. */
  value: string;
  score: number;
  /** The similar events behind it that the user may see. */
  basedOn: Pick<PublishedEvent, "id" | "title">[];
  /** How many more there are. */
  others: number;
}

/** An event with everything that is suggested for it. */
export interface SuggestedEvent {
  event: PublishedEvent;
  suggestions: SuggestedLabel[];
}

/** What waits for a decision of this user, the surest first. */
export async function listSuggestions(
  database: Database,
  access: Access,
  limit: number,
): Promise<{ items: SuggestedEvent[]; count: number }> {
  const open: Suggestion[] = [];
  for (const kind of labelKinds) {
    if (isShown(await database.suggestionSettings.get(kind))) {
      open.push(...(await database.suggestions.listOpen(kind)));
    }
  }
  const units = new Set((await database.orgUnits.list()).map(({ id }) => id));
  const known = open
    .filter(({ kind, value }) => kind !== "unit" || units.has(value))
    .toSorted((a, b) => b.score - a.score);

  const byEvent = Map.groupBy(known, ({ eventId }) => eventId);
  const events = await eventsById(database, [...byEvent.keys()]);
  const visible = [...byEvent].flatMap(([id, suggestions]) => {
    const event = events.get(id);
    return event && mayEdit(access, event) ? [{ event, suggestions }] : [];
  });
  const shown = visible.slice(0, limit);

  const similar = await eventsById(
    database,
    shown.flatMap(({ suggestions }) => suggestions.flatMap(({ basedOn }) => basedOn)),
  );
  return {
    count: visible.length,
    items: shown.map(({ event, suggestions }) => ({
      event,
      suggestions: suggestions.map(({ id, kind, value, score, basedOn }) => {
        const open = basedOn.flatMap((eventId) => {
          const other = similar.get(eventId);
          return other && mayEdit(access, other) ? [{ id: other.id, title: other.title }] : [];
        });
        return {
          id,
          kind: kind as LabelKind,
          value,
          score,
          basedOn: open,
          others: basedOn.length - open.length,
        };
      }),
    })),
  };
}

/**
 * Accepts a suggestion, which corrects the event at once, or rejects it for good. Either way it
 * counts when the quality is checked the next time.
 */
export async function decideSuggestion(
  database: Database,
  access: Access,
  { suggestionId, verdict }: { suggestionId: string; verdict: "accepted" | "rejected" },
  now: Date,
): Promise<void> {
  await database.transaction(async (repositories) => {
    const { suggestions, events, auditLog } = repositories;
    await events.lock();
    const suggestion = await suggestions.get(suggestionId);
    const event = suggestion && (await events.get(suggestion.eventId));
    if (!event || event.withdrawnAt || suggestion.kind === "duplicate") {
      throw new NotFoundError("The suggestion does not exist");
    }
    authorize(access, "update", { type: "Event", unitId: event.unitId });
    if (!(await suggestions.decide(suggestionId, verdict, access.userId, now))) {
      throw new NotFoundError("The suggestion is not waiting for a decision");
    }
    await auditLog.record({
      actorId: access.userId,
      action: `suggestion.${verdict}`,
      targetType: "Event",
      targetId: event.id,
      details: {
        [suggestion.kind === "unit" ? "unitId" : "categories"]: JSON.stringify(suggestion.value),
      },
    });
    if (verdict === "rejected") return;
    await correctWithin(repositories, access, event.id, now, ({ categories }) =>
      suggestion.kind === "unit"
        ? { unitId: suggestion.value }
        : { categories: [...new Set([...categories, suggestion.value])] },
    );
  });
}

/** How a kind of suggestion is doing. */
export interface SuggestionState extends SuggestionSetting {
  /** Whether people get to see it at the moment. */
  isShown: boolean;
  accepted: number;
  /** For duplicates, pairs that only the model found and that are different events. */
  rejected: number;
}

/** For admins. */
export async function listSuggestionStates(
  { suggestions, suggestionSettings, matchDecisions }: Database,
  access: Access,
): Promise<SuggestionState[]> {
  authorize(access, "read", { type: "SuggestionSetting" });
  return Promise.all(
    suggestionKinds.map(async (kind) => {
      const setting = await suggestionSettings.get(kind);
      if (kind !== "duplicate") {
        const decided = await suggestions.countDecided(kind);
        return { ...setting, ...decided, isShown: isShown(setting) };
      }
      // There is nothing to check them on: editors have only decided about what was on the list.
      const { same, different } = await matchDecisions.countByReason("meaning");
      return { ...setting, accepted: same, rejected: different, isShown: setting.isEnabled };
    }),
  );
}

export async function setSuggestionLimits(
  database: Database,
  access: Access,
  { kind, ...limits }: Partial<SuggestionLimits> & Pick<SuggestionSetting, "kind">,
): Promise<void> {
  authorize(access, "update", { type: "SuggestionSetting" });
  await database.transaction(async ({ suggestionSettings, auditLog }) => {
    await suggestionSettings.setLimits(kind, limits);
    await auditLog.record({
      actorId: access.userId,
      action: "suggestion.settings-changed",
      targetType: "SuggestionSetting",
      targetId: kind,
      details: {
        kind,
        ...Object.fromEntries(Object.entries(limits).map(([name, value]) => [name, String(value)])),
      },
    });
  });
}

const isShown = (setting: SuggestionSetting) => setting.isEnabled && isGoodEnough(setting, setting);

const mayEdit = (access: Access, { unitId }: PublishedEvent) =>
  isAllowed(access, "update", { type: "Event", unitId });

async function eventsById({ events }: Database, ids: string[]) {
  const found = await events.listByIds([...new Set(ids)]);
  return new Map(found.filter(({ withdrawnAt }) => !withdrawnAt).map((event) => [event.id, event]));
}
