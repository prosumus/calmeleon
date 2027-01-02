"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireSession } from "../../server/current-user.ts";
import {
  linkFeedOrganizer,
  linkFeedOrganizerPlace,
  linkFeedPlace,
} from "../../server/feed-records.ts";
import { type ActionState, runAction } from "../action.ts";
import { adminAreaPath } from "../areas.ts";
import { areaOf } from "./record-options.ts";

const Link = z.object({
  kind: z.enum(["place", "organizer", "organizerPlace"]),
  id: z.uuid(),
  targetId: z.union([z.literal("").transform(() => null), z.uuid()]),
});

const services = {
  place: linkFeedPlace,
  organizer: linkFeedOrganizer,
  organizerPlace: linkFeedOrganizerPlace,
};

/** Links a record to a managed place or a unit. Without a target it removes the link. */
export async function linkFeedRecordAction(_: ActionState, form: FormData): Promise<ActionState> {
  const isPlace = form.get("kind") === "place";
  const path = adminAreaPath(areaOf[isPlace ? "place" : "organizer"]);
  const { database, access } = await requireSession(path);
  const state = await runAction(async () => {
    const { kind, ...link } = Link.parse(Object.fromEntries(form));
    await services[kind](database, access, link, new Date());
    return undefined;
  });
  revalidatePath(path, "layout");
  return state;
}
