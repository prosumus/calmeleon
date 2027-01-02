import type { FeedRecordKind } from "../../server/feed-records.ts";
import { adminAreaPath } from "../areas.ts";

/** The area of the administration in which each kind is shown. */
export const areaOf = { place: "places", organizer: "units" } as const satisfies Record<
  FeedRecordKind,
  string
>;

export const feedRecordsPath = (kind: FeedRecordKind) => `${adminAreaPath(areaOf[kind])}/feeds`;
