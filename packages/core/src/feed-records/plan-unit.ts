import { locationKey } from "../places/find-place.ts";
import type { FeedOrganizerData } from "./collect.ts";

export type UnitPlan =
  | { kind: "link"; unitId: string }
  | { kind: "create"; name: string }
  /** Waits for a person. */
  | { kind: "open" };

const MAX_NAME = 200;

/**
 * Decides which unit an organiser from a feed is: the only one with its name, or a new one. Stays
 * open if several have the name, or if the feed gives none.
 */
export function planUnit(
  { name, shortName }: Pick<FeedOrganizerData, "name" | "shortName">,
  units: readonly { id: string; name: string }[],
): UnitPlan {
  // Many programs fill in the address where the name is missing.
  const own = [name, shortName].find((text) => text !== null && !text.includes("@"));
  const key = locationKey(own ?? "");
  if (!own || key === "" || own.length > MAX_NAME) return { kind: "open" };
  const [same, ...others] = units.filter((unit) => locationKey(unit.name) === key);
  if (others.length > 0) return { kind: "open" };
  return same ? { kind: "link", unitId: same.id } : { kind: "create", name: own };
}
