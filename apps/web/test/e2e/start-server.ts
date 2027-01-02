import { createServer } from "node:http";

import { publishEvents } from "@calmeleon/pipeline";

import { addCorrectableEvent } from "../support/correctable-event.ts";
import { startLoginEnvironment } from "../support/login-environment.ts";
import { addPossibleDuplicates } from "../support/possible-duplicates.ts";
import { addPublicEvents } from "../support/public-events.ts";
import { addSuggestions, showSuggestions } from "../support/suggestions.ts";
import { testEvent } from "../support/test-event.ts";
import { startWebServer } from "../support/web-server.ts";
import { startTestWorker } from "../support/worker.ts";

// Started by playwright.config.ts with the port as argument; ends with SIGTERM.
const port = Number(process.argv[2]);
const environment = await startLoginEnvironment(`http://127.0.0.1:${port}`, { isSetUp: false });

const { orgUnits } = environment.database;
const city = await orgUnits.create({
  slug: "stadt",
  name: "Stadt",
  parentId: null,
  address: "Marktplatz 1",
  latitude: 50.1,
  longitude: 8.5,
});
const school = await orgUnits.create({
  slug: "musikschule",
  name: "Musikschule",
  parentId: city.id,
});

await addPossibleDuplicates(environment.database, { city: city.id, school: school.id });
await addPublicEvents(environment.database, { city: city.id, school: school.id });
await addCorrectableEvent(environment.database, school.id);
await showSuggestions(environment.database);
await addSuggestions(environment.database, school.id);

// For the rules. In June there are the possible duplicates.
const office = await environment.database.sources.create({
  slug: "rathaus",
  name: "Rathaus",
  url: "https://example.org/feed.ics",
  enabled: false,
  ownerUnitId: city.id,
});
for (const title of ["Workshop intern", "Internationales Winterfest"]) {
  const event = testEvent(title, "2027-02-15");
  await environment.database.sourceEvents.upsert({ sourceId: office.id, event, contentHash: "1" });
}
await environment.database.sourceEvents.upsert({
  sourceId: office.id,
  contentHash: "1",
  event: testEvent("Fachtag", "2027-02-16", {
    location: "Bürgerhaus",
    locationDetails: { uid: "ort-1", shortName: "BH", address: "Lindenweg 3, Musterstadt" },
    organizer: { name: "Kulturamt", address: null },
    organizerDetails: {
      uid: "amt-1",
      shortName: "KA",
      email: "kulturamt@example.org",
      phone: "030 123",
      url: "https://example.org/kulturamt",
    },
  }),
});
await publishEvents(environment.database, new Date("2027-02-01T12:00:00Z"));

const worker = await startTestWorker(environment.databaseServer.url);
const server = await startWebServer(port, { ...environment.env, ADDRESS_LOOKUP: "google" });

// `logIn` adds its users here, because the tests run in other processes.
const users = createServer((request, response) => {
  void environment.addUser((request.url ?? "").slice(1)).then(() => response.end());
}).listen(port + 1, "127.0.0.1");

process.once("SIGTERM", () => {
  users.close();
  void Promise.all([server.stop(), worker.stop()]).then(() => environment.stop());
});
