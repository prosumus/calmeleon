# Instructions for coding agents

calmeleon synchronises ICS calendars, applies rules for organisers and duplicates, and publishes the result.

**Status: early development.** The workspace, the UI shell with login, rights and API tokens, the data model with its first repositories and the worker exist. The worker fetches the sources on schedule and stores their events (`apps/worker/src/sync/`), and then builds the published events from them (`packages/pipeline`). In the administration, editors maintain sources, organisation units and published calendars, correct published events and decide about possible duplicates, and admins edit the rules and maintain the places. A language model in the worker suggests organisations, categories and possible duplicates (`packages/ml`). The public website, the REST API and the ICS links show the published events. Features follow issue by issue.

## Commands

Node.js 26 and pnpm 12 (version in `package.json`). Run everything from the repository root.

| Command | Does |
|---|---|
| `pnpm install` | Install dependencies |
| `pnpm dev` | Start web (<http://localhost:3000>) and worker, restarting on changes. The worker needs `DATABASE_URL`, the administration [three more variables](README.md#development) |
| `pnpm check` | Everything CI checks except `test:deployment`. Run it once before you push |
| `pnpm format` | Format code; Markdown is left alone |
| `pnpm test:unit` | Unit tests. One file: `pnpm vitest run --project unit <path>` |
| `pnpm licenses:check` | Refuse dependencies whose licence does not fit an MIT project |
| `pnpm db <command>` | Prisma CLI for `packages/db`, see [below](#changing-the-data-model) |
| `pnpm db:check` | Check that the migration files are intact |
| `pnpm model:fetch` | Download the language model, once. Integration tests need it |
| `pnpm test:integration` | Needs Docker and the language model. Build, then integration tests. Without a new build: `pnpm vitest run --project integration <path>` |
| `pnpm test:coverage` | Needs the same. Build, then unit and integration tests with the coverage limits |
| `pnpm test:chart` | Needs Helm. Render the Helm chart for the supported values |
| `pnpm test:deployment` | Needs Docker, Helm, kind and kubectl. Build the image and install it in a new local cluster |
| `pnpm test:e2e` | Needs Docker. Build, then Playwright. Once: `pnpm playwright install chromium`, or set `PLAYWRIGHT_CHROMIUM_PATH` to an installed Chromium |

## Conventions in the code

- Unit tests stand next to the code as `*.test.ts`. Integration tests are in `<package>/test/integration/` and run against the built processes. End-to-end tests are in `apps/web/test/e2e/*.spec.ts`. All are found by path; `vitest.config.ts` needs no entry for a new package.
- Web tests that need a login use `startLoginEnvironment` and `Visitor` from `apps/web/test/support`, or `logIn` in end-to-end tests. Only `admin` exists from the start; add others with `environment.addUser(name)`. `logIn` does that itself. End-to-end tests share one database, so use `newName()`.
- Packages in `packages/` export their TypeScript source and have no build step. Next.js and tsdown compile them into the apps. Import them by name (`@calmeleon/core`) after adding `"@calmeleon/core": "workspace:*"` to `dependencies`; in `apps/worker` to `devDependencies`, because they are bundled and would otherwise end up in the image twice.
- Relative imports carry the file extension (`./time-zone.ts`), and only erasable TypeScript is allowed (no `enum`, no parameter properties), because Node.js runs the sources directly during development.
- `packages/core` may import only the libraries in `pureLibraries` in `eslint.config.ts`. Extend that list only with libraries that do no I/O.
- Calculate dates with `Temporal`, which needs no import. `SourceEvent` in `packages/core` carries them as text. Never turn the calendar dates of an all-day event into instants.
- Dates of a series come from `expandSeries` in `packages/core/src/series/`. It limits the work a hostile rule can cause; do not use `rrule-temporal` or ical.js for it directly. Whatever changes an `Event` calls `updateOccurrences` from `@calmeleon/pipeline` in the same transaction, for a changed occurrence also with the ID of its series.
- A version used by several packages goes into the `catalog` in `pnpm-workspace.yaml`.
- **Chart:** a new environment variable of an app goes into `deploy/helm/templates/`, `values.yaml` and `values.schema.json` if it can be set, `deploy/test/chart.test.ts` and `docs/installation.md`. In a container's `command`, Kubernetes shortens `$$` to `$`. What an app writes needs a volume, because the file system is read-only, and a new connection to the outside needs a rule in `network-policy.yaml`.
- **Metrics** of the worker go into `apps/worker/src/metrics.ts` and the table in `docs/installation.md`, never with personal data or feed URLs as labels. Alerts are in `deploy/helm/templates/monitoring.yaml`.
- **Automatic updates** install every green commit on `main` within minutes, with the chart from that commit and the settings of the previous one. New settings of the chart therefore need a default that works.
- New CI jobs go into `needs` of `all-checks` in `.github/workflows/ci.yml`; that is the one check `main` requires.
- Keep Next.js files such as `page.tsx` and `layout.tsx` to composition and put logic into modules with unit tests. Those files and the worker's `main.ts` are not counted in the coverage.
- Keep `main.ts` of the worker to wiring; logic goes into modules that can be tested. Background work is a pg-boss job, set up in a `start…Jobs` function that `startWorker` calls. Jobs can run twice after a crash, so they must be repeatable.
- **Rules:** check a document with `parseRuleSet` or `parseRuleSetYaml` before it is saved, and run it with `createRuleEngine`, once per rule set and not per event. Both need the paths from `unitPaths`. A new operator, field or problem code needs its schema in `rule-set.ts`, its meaning in `engine.ts` and a line in `docs/rules.md`, and its place in the editor (`apps/web/src/admin/rules/`) with a German text. Code for the browser imports from `@calmeleon/core/rules`, which leaves out everything else.
- **Fields of source events:** a new one needs its place in `packages/core/src/events/`, an empty value in `NO_FURTHER_FIELDS`, and a higher `FEED_READER_VERSION`, so that sources are read again. What a feed says beyond the standard is read in `further-properties.ts`, which must never make an event fail.
- **Patterns and expressions from rules** run only through `compilePattern` and `compileExpression`, never through `RegExp` or the CEL library directly. Before you allow another CEL function, make sure that it cannot repeat or make texts grow.
- **Published events** are written only by `publishEvents` in `packages/pipeline`, which the worker runs after every change (`queuePublish`). To change how they are derived, change `runPipeline` in `packages/core/src/pipeline/`; its result must not depend on the order of sources or events. Whoever shows or publishes events leaves out those with `withdrawnAt`.
- **Corrections:** change them only through `apps/web/src/server/events.ts`. Never write a corrected value into `Event` directly; the next run would overwrite it. A new field that can be corrected needs its type in `packages/core/src/corrections/corrections.ts`, its check in `correction-values.ts`, its column in `packages/pipeline/src/event-row.ts`, its place in the form in `apps/web/src/admin/events/` and a line in `docs/architecture.md`.
- **Changing rule sets:** the website saves, previews and activates versions only through `apps/web/src/server/rule-sets.ts`. Never set `RuleSet.status` without running the pipeline in the same transaction, as `activateRuleSet` in `packages/pipeline` does.
- **Public events:** whatever the public sees comes from `publicEvents` in `packages/db`, which also evaluates filters. Never read `events` for it. A new filter field needs its name in `packages/core/src/filter/event-filter.ts`, its meaning in `matching` in `packages/db/src/public-events.ts`, its parameter in `apps/web/src/calendar/event-query.ts` and `view-state.ts`, its field in `filter-bar.tsx` and a line in `docs/architecture.md`.
- **REST API:** routes are in `apps/web/src/api/api.ts` with their schemas in `schemas.ts`. Throw the errors of `src/server/errors.ts`; `problem.ts` turns them into answers. Test a route in `test/integration/api.test.ts` with `ask`, which checks the answer against the OpenAPI document. What needs a login goes into `editor-routes.ts` with `common`, calls the service function of the administration, and is tested in `api-editors.test.ts`, also without the right and without a token.
- **Jobs from the website:** use `queue` from `areaPage` or `requireSession`. Send after the transaction, and through `ifPossible` when the request only follows a saved change. A new queue needs its name and data type in `packages/db/src/job-queue.ts`, and the worker creates it in a `start…Jobs` function. The website itself never fetches a feed.
- **Language model:** open it only with `openEmbedder` from `@calmeleon/ml/embedder`, which switches off the reports of ONNX Runtime to Microsoft, and in the worker only in its own process (`startEmbedProcess`). `@calmeleon/ml` itself does not load it. What the model reads comes from `eventText`.
- **Suggestions:** the worker alone makes them (`updateSuggestions`), and the website decides them only through `apps/web/src/server/suggestions.ts`, where accepting is a correction. Show a kind only if `isGoodEnough`. Measure on decisions by people, never on what rules assigned. Similar events (`updateSimilarEvents`) reach the review list only through `findDuplicates`, which puts rules and decisions first and never merges them.
- **ICS output:** only through `writeFeed` in `packages/core/src/ics/`. Every change there needs a test that reads the result back with `parseFeed`.
- **Places:** change them only through `apps/web/src/server/places.ts`. Which place a text means is decided only by `createPlaceFinder` in `packages/core/src/places/find-place.ts`, which must stay careful: what is not certain is a `suggestion` and waits in `apps/web/src/server/place-texts.ts`. Let people choose a place with `PlaceField`. Which kind fits below which is decided in `packages/core/src/places/place-tree.ts`; a new kind also needs its value in `contract.prisma` and its name in `de.json`. Places and organisations share the address fields: `Address` in `packages/core`, `AddressFields` and `addressForm` in `apps/web/src/admin/address/`.
- **Places and organisers of feeds** (`FeedPlace`, `FeedOrganizer`): only `updateFeedRecords` in `packages/pipeline` writes what feeds say, only `createFromFeeds` makes places and organisations from them, and only `apps/web/src/server/feed-records.ts` links them for admins. What they become is decided by the pure functions in `packages/core/src/feed-records/`, which must never guess, and never touch what a person linked, changed or deleted. Show the records, and `email`, `phone` and `website` of places and organisations, only in the administration. A new field goes into `collect.ts`, `contract.prisma`, `contactOf` if it is contact data, and `record-page.tsx`.
- **Looking up addresses:** only through `createGeocoder` in `apps/worker/src/geocoding/`, when somebody asks for it, or once for each `AddressQuery` of the pipeline. Never log its errors, which contain the key. Coordinates of Google are marked with `coordinatesFromGoogle`; pass changes of an address through `withOrigin`.
- **Places in public:** show `where` or `fullWhere` of a public event, never `location` alone, and take address, coordinates and the map link from its `place`, which has them from the building if need be.
- **Duplicates:** compare texts only through `comparableText` and `similarity` in `packages/core/src/duplicates/`.
- Apps reach the database through `openDatabase()` from `@calmeleon/db` and its repositories, one file per model in `packages/db/src/`. Add methods there when a feature needs them. Writes that belong together go into `database.transaction((repositories) => …)`.

## Changing the data model

1. Edit `packages/db/prisma/contract.prisma`.
2. `pnpm db contract emit`. Stop if it fails: the next step would use the previous contract.
3. `pnpm db migration plan --name <name>`, then read the new folder in `packages/db/migrations/app/`.
4. `pnpm db migration ref set db <new folder>`, so that the next plan starts there. `pnpm db db migrate` does the same while it updates the database in `DATABASE_URL`.
5. Commit `contract.json`, `contract.d.ts` and everything in `migrations/`. Never edit these by hand, and never change a migration that is on `main`.

Only one open pull request may change the data model. If `main` got another migration meanwhile, delete yours, merge `main`, and repeat from step 2.

## Conventions in the UI

- Routes are in `apps/web/app`, everything else in `apps/web/src`. Every page uses `PageHeader` for its only `h1`, and `Main` unless a layout already provides it (`app/admin/layout.tsx` does).
- **Colours:** use the theme classes such as `bg-accent`, never colour values in components. The values are in `apps/web/app/globals.css`, always as `#rrggbb`, because the map reads them.
- **Texts:** add them to `apps/web/messages/de.json` and read them with `useTranslations`, or `getTranslations` in async server components. For page titles export `generateMetadata`, not `metadata`. Delete keys that are no longer used; a test checks it.
- **Dates and numbers:** `useFormatter` or `getFormatter` with a name from `src/i18n/formats.ts`. `Intl` and `toLocaleString` fail lint. A page that shows the current time needs `await connection()`, or it keeps the time of the build.
- **Event times:** show them with `EventTime` from `src/components/event-time.tsx`, and one date of an event with `shownTime`.
- **Public calendar:** components are in `src/calendar/`, and `loadCalendar` reads what the page shows. Everything a visitor chooses is in the address, read and written only through `view-state.ts`. Link to an event with `eventPath`. Where an event is on the map is decided only by `locateEvents`; the map must never say something that the list beside it does not. Tests replace OpenFreeMap with `replaceTiles`.
- **Rule editor:** `conditions.ts` and `editor-rules.ts` must convert every valid document without loss; the test with generated conditions proves it. Read [how it is built](docs/rules.md#how-it-is-built) before you change it.
- **Login and rights:** make every page of the administration with `areaPage(area, render)`; `render` gets `user`, `access` and `database`. Service functions are in `src/server/` and take `database` and `access` first. Server actions call `requireSession`, check their input with Zod inside `runAction`, and call a service function; `ActionForm` shows the result. `src/admin/sources/` is an example. Show `user.username`, never `user.email`, which is a placeholder.
- **Forms of the administration:** `EditForm` with `TextInput` and `SelectField` for fields, which keeps what was entered and marks refused fields; `DeleteForm` for a button with a second question; `ActionForm` for a single button. Put parts of a page into `Section`, and show the history of an object with `ChangeSection`. A new error class from `src/server/errors.ts` needs its line in `src/admin/action.ts` and its text in `admin.actionErrors`; a new audit action needs its text too.
- **Administration area:** replace `AreaPlaceholder` in `app/admin/<area>/page.tsx`, put its components in `src/admin/<area>/` and its texts under `admin.areas.<area>`. Do not touch other areas. A new area also needs an entry in `src/admin/areas.ts`.
- **Client components** import only types from `@calmeleon/core`; anything else makes browsers load all of it, including the rule engine. The rule editor is the exception.
- **Links:** HeroUI's `Link` with `href`; it uses the Next.js router.
- Add each new page to the list in `test/e2e/shell.spec.ts`, which checks accessibility and the width on a phone.

## Read first

| Before you | Read |
|---|---|
| start any work | the GitHub issue and [docs/concept.md](docs/concept.md) |
| change code structure, database, API or deployment | [docs/architecture.md](docs/architecture.md) |
| touch the image or the chart | [docs/installation.md](docs/installation.md) and [docs/architecture.md](docs/architecture.md#deployment-on-kubernetes) |
| touch rules or duplicate matching | [docs/rules.md](docs/rules.md) |
| touch suggestions or the language model | [docs/machine-learning.md](docs/machine-learning.md) |
| touch colours or the logo | [docs/brand.md](docs/brand.md) |
| write tests | [docs/testing.md](docs/testing.md) |
| question a choice | [docs/decisions.md](docs/decisions.md) |

## Always

- **Work from an issue.** Keep GitHub's own issue status correct at every step, as described in [CONTRIBUTING.md](CONTRIBUTING.md). When you start, assign the issue and set it and its epic to *In progress*: `gh api -X PATCH repos/prosumus/calmeleon/issues/<number> -f status="In progress"`. Link the pull request with `Closes #<number>`, and check that the issue moves to *In review* and after merging to *Done*. New issues become sub-issues of an epic (issue type *Epic*). Create no status labels, no milestones and no task lists in files.
- **Test everything** with unit and integration tests in the same pull request. Never skip or weaken a test.
- **Document everything** in the same pull request, for both audiences: people (`README.md`, `docs/`) and agents (this file). Delete statements that are no longer true.
- **Use libraries** instead of own code wherever reasonable. Check the [chosen libraries](docs/architecture.md#libraries-instead-of-own-code) and the [criteria](CONTRIBUTING.md#libraries) first, and look up the current version and licence in the registry rather than from memory.
- **English** for code, comments, commits, issues and docs. **German** for UI texts, and only in `apps/web/messages/de.json`.
- Record new decisions in `docs/decisions.md`. Entries marked *Given* come from the project owner: ask before departing from them.

## Boundaries

These are checked by lint where possible; `test/boundaries.test.ts` proves it.

- `packages/core` is pure: no Prisma, Next.js, network, file system or current time.
- Only `packages/db` imports Prisma.
- `packages/pipeline` is for what the worker and the website both run on the database. It does not check rights; service functions in the website do that before they call it.
- Stored source events are never modified after import. Published events are always derived from them plus the editors' corrections, which are stored separately.
- Editing rights depend on the organisation unit. Every service function calls `authorize` from `@calmeleon/core` before it reads or writes, and records changes in `auditLog` in the same transaction. New rules go into `packages/core/src/access/access.ts` with a row in its test matrix; see [Login and rights](docs/architecture.md#login-and-rights).
- Machine learning only suggests. It never merges, assigns or publishes, and no event data goes to an external service.
- Event content and feed URLs are untrusted input. Fetch feeds only through `createFeedFetcher` in `apps/worker/src/feed/`, and log their URLs, also in the audit log, only through `maskFeedUrl` from `@calmeleon/db`.
- No personal data, private feed URLs, or host names and values of a real installation in fixtures, logs, issues or commits. This repository is public.

## Where your training data is probably wrong

- **Prisma 8 is not Prisma 7.** There is no `@prisma/client`, `prisma generate` or `prisma migrate`. The steps are [above](#changing-the-data-model). Queries look like `db.orm.public.Event.where({ … }).all()`. Use `@onCreate(uuid())`, not `@default(uuid())`. Look things up at <https://www.prisma.io/docs/llms.txt>, and ignore pages under `/v6/` or `/v7/`.
- In `contract.prisma`, a unique key treats two `NULL` values as different. Database errors carry `sqlState`, for example `23505` for a unique key.
- **HeroUI 3 is not HeroUI 2.** There is no `HeroUIProvider`, and styles come from `@import "@heroui/styles"` after Tailwind.
- **Tailwind CSS 4** is configured in CSS, not in `tailwind.config.js`.
- **TypeScript stays at 6.0** until `typescript-eslint` accepts 7.
- **ESLint 10** uses the Next.js and React Hooks plugins directly. `eslint-config-next` brings plugins that do not support ESLint 10; do not add it back.
