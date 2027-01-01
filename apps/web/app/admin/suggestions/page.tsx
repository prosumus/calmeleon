import { areaPage } from "../../../src/admin/area-access.tsx";
import { areaMetadata } from "../../../src/admin/area-page.tsx";
import { SuggestionList } from "../../../src/admin/suggestions/suggestion-list.tsx";
import { unitLabels } from "../../../src/admin/unit-labels.ts";
import { listSuggestions, listSuggestionStates } from "../../../src/server/suggestions.ts";

const LIMIT = 50;

export const generateMetadata = areaMetadata("suggestions");

export default areaPage("suggestions", async ({ database, access }) => {
  const [{ items, count }, units, states] = await Promise.all([
    listSuggestions(database, access, LIMIT),
    database.orgUnits.list(),
    access.isAdmin ? listSuggestionStates(database, access) : [],
  ]);
  return <SuggestionList items={items} count={count} units={unitLabels(units)} states={states} />;
});
