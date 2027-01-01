import { getDatabase } from "../server/database.ts";
import { createApp } from "./app.ts";

/** The one instance behind the routes of Next.js. */
export const publicApp = createApp(getDatabase);
