import { createServer } from "node:http";

import { startLoginEnvironment } from "../support/login-environment.ts";
import { addPossibleDuplicates } from "../support/possible-duplicates.ts";
import { addCorrectableEvent } from "../support/correctable-event.ts";
import { startWebServer } from "../support/web-server.ts";
import { startTestWorker } from "../support/worker.ts";

// Started by playwright.config.ts with the port as argument; ends with SIGTERM.
const port = Number(process.argv[2]);
const environment = await startLoginEnvironment(`http://127.0.0.1:${port}`, { isSetUp: false });

const { orgUnits } = environment.database;
const city = await orgUnits.create({ slug: "stadt", name: "Stadt", parentId: null });
const school = await orgUnits.create({
  slug: "musikschule",
  name: "Musikschule",
  parentId: city.id,
});

await addPossibleDuplicates(environment.database, { city: city.id, school: school.id });

await addCorrectableEvent(environment.database, school.id);

const worker = await startTestWorker(environment.databaseServer.url);
const server = await startWebServer(port, environment.env);

// `logIn` adds its users here, because the tests run in other processes.
const users = createServer((request, response) => {
  void environment.addUser((request.url ?? "").slice(1)).then(() => response.end());
}).listen(port + 1, "127.0.0.1");

process.once("SIGTERM", () => {
  users.close();
  void Promise.all([server.stop(), worker.stop()]).then(() => environment.stop());
});
