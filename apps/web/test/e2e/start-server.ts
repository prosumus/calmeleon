import { startLoginEnvironment } from "../support/login-environment.ts";
import { addPossibleDuplicates } from "../support/possible-duplicates.ts";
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

const server = await startWebServer(port, environment.env);

process.once("SIGTERM", () => {
  void server.stop().then(() => environment.stop());
});
