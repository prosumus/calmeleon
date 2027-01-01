import { notFound } from "next/navigation";
import { cache } from "react";

import { getDatabase } from "../server/database.ts";
import { NotFoundError } from "../server/errors.ts";
import { getEvent } from "../server/public-calendar.ts";

/** The event for a page, read once per request. Shows "not found" for one that is not public. */
export const findEvent = cache(async (id: string) => {
  const database = getDatabase();
  if (!database) notFound();
  try {
    return await getEvent(database, id);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
});
