import { publishEvents } from "@calmeleon/pipeline";

import { startLoginEnvironment } from "../support/login-environment.ts";
import { addPossibleDuplicates } from "../support/possible-duplicates.ts";
import { testEvent } from "../support/test-event.ts";
import { startWebServer } from "../support/web-server.ts";

// Started by playwright.config.ts with the port as argument; ends with SIGTERM.
const port = Number(process.argv[2]);
const environment = await startLoginEnvironment(`http://127.0.0.1:${port}`);

const { orgUnits } = environment.database;
const city = await orgUnits.create({ slug: "stadt", name: "Stadt", parentId: null });
const school = await orgUnits.create({
  slug: "musikschule",
  name: "Musikschule",
  parentId: city.id,
});

await addPossibleDuplicates(environment.database, { city: city.id, school: school.id });

// For the rules. In June there are the possible duplicates.
const office = await environment.database.sources.create({
  slug: "rathaus",
  name: "Rathaus",
  url: "https://example.org/feed.ics",
  ownerUnitId: city.id,
});
for (const title of ["Workshop intern", "Internationales Winterfest"]) {
  const event = testEvent(title, "2027-02-15");
  await environment.database.sourceEvents.upsert({ sourceId: office.id, event, contentHash: "1" });
}
await publishEvents(environment.database, new Date("2027-02-01T12:00:00Z"));

const server = await startWebServer(port, environment.env);

process.once("SIGTERM", () => {
  void server.stop().then(() => environment.stop());
});
