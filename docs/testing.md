# Testing

Everything that is built is covered by unit **and** integration tests. A change without them is not finished.

| Level | Covers | Tools | Runs |
|---|---|---|---|
| Unit | `packages/core`: parsing, conditions, similarity, grouping, merging; formatting and validation elsewhere | Vitest, fast-check for generated input | Every commit, no database or network |
| Integration | Repositories and migrations, the whole pipeline, every API endpoint, access rules, jobs | Vitest, Testcontainers with PostgreSQL 18, a local HTTP server that serves ICS files | Every pull request |
| End-to-end | The main paths through the UI, plus accessibility checks | Playwright | Every pull request, small set |
| Deployment | The chart renders for all supported values; it installs, upgrades with a migration and keeps the data | Helm, kind | Every pull request |

Unit tests stand next to the code as `*.test.ts`, integration tests in `<package>/test/integration/`. Most integration tests of `apps/` start the built process, so `pnpm test:integration` builds first. The import boundaries have their own test in `test/boundaries.test.ts`.

UI texts are covered by `test/ui-texts.test.ts`: it proves that lint refuses hard-coded texts, and that the message file has exactly the keys in use.

## Rules

- Integration tests use a real PostgreSQL. The database and Prisma are not mocked.
- `startTestDatabase()` from `@calmeleon/db/testing` starts an empty PostgreSQL 18 in Docker with all migrations applied. Call it once per test file and stop it at the end. Its `execute` runs SQL for data that has no repository method.
- Tests never call the internet. Feeds come from files in `packages/core/test/fixtures`. `startFeedServer` in `apps/worker/test/feed-server.ts` serves them, or any other answer, on a local port.
- Nothing about the login is mocked. `startLoginEnvironment` in `apps/web/test/support` starts a database with the user `admin`; its `addUser` adds others, all with the password `PASSWORD`. `Visitor` fills in the forms over HTTP, and `logIn` does so in the end-to-end tests, where it also creates the user. Their first test, `set-up.ts`, sets up `admin`.
- The end-to-end tests also run the worker. `startTestWorker` in `apps/web/test/support` starts one that may fetch from this computer, which the real one refuses; `startFeedServer` gives it feeds. `addPublicEvents` fills the public calendar around today.
- Components without interaction are tested with `renderHtml` from `apps/web/test/support/render.tsx`, with the rows in `rows.ts`. Interaction belongs in end-to-end tests, which check accessibility with `expectAccessible`.
- A bug fix starts with a test that fails because of the bug.
- Each integration test creates its own data and can run alone.
- Time is passed in as a parameter, so that tests do not depend on today's date.
- Suggestion logic is tested with a fake model that returns fixed vectors. A few integration tests run the real model and check rankings, not exact scores. Download it once with `pnpm model:fetch`; without it they fail.
- Never skip, disable or loosen a test to get a green build.
- Coverage must be at least 90 % of lines and branches in `packages/core` and 80 % elsewhere. It shows gaps; it does not prove that the tests are good.

## Deployment tests

They are in `deploy/test/`. `chart.test.ts` renders the chart and needs only Helm. `deployment.test.ts` builds the image, starts a Kubernetes cluster with [kind](https://kind.sigs.k8s.io/) and goes through the life of an installation: install, upgrade, restart of the database, uninstall and install again. It needs Docker 28 or newer, kind, kubectl and Helm, takes a few minutes and deletes the cluster at the end.

- For the upgrade, `createPreviousVersion` in `packages/db/test/support` takes the last migration away. Every new migration is therefore tested without a change to the test.
- `KIND_CONFIG` names a [configuration file](https://kind.sigs.k8s.io/docs/user/configuration/) for computers that need one.
- One test checks that the NetworkPolicies are enforced. It fails where the network plugin of kind cannot load its rules into the kernel, as in some sandboxes; in CI it can.

## Cases that must be covered

| Area | Cases |
|---|---|
| ICS input | Folded lines, also within a letter, missing `UID`, duplicate `UID`, wrong encoding, missing `VTIMEZONE`, one faulty event among good ones, truncated file |
| Time | Daylight saving changes, all-day events, times without a zone, series with exceptions and moved dates |
| Fetching | `304`, timeout, oversized file, redirects, redirect to a private address, HTML instead of ICS |
| Removal | Event disappears, source returns an empty calendar, more than half of the events vanish |
| Rules | Every operator and combination, missing fields, umlauts at word limits, hostile patterns in linear time, faulty documents with the place of the error |
| Custom expressions | Too large or too deep, built-in `matches`, hostile pattern in `matchesPattern`, repetition inside a repetition, unknown or missing field, wrong result type, unknown unit, failure at run time |
| Matching | Chain of similar events, titles that differ only in a number or level (course A1 and B1), two sources with the same `UID` for different events, editor's decision against a rule |
| Rights | Right on a parent, the unit itself, a sibling and a child; moving an event between units; withdrawn right; token of a restricted user; lists without foreign entries |
| Corrections | Correction survives a sync, source changes the corrected field, event is split after a correction, changed occurrence of a corrected series, moving an event back without the right on the old unit, sending an unchanged form |
| Suggestions | Model switched off or failing, private events left out, suggestion for an event the user may not edit, quality below the limit, new model version |
| Repetition | Running the same sync twice changes nothing; the order of the sources does not change the result |
| Public API | Every filter field and its exclusion, pages with equal starts, unknown parameters and units, hidden events, answers match the OpenAPI document |
| Public calendar | Filter of the address equals the filter of the ICS link, unit with those below it, unknown unit, event that is open already, night across midnight, whole weeks around a month, hostile descriptions, copying a link |
| Publishing | The same `UID` in overlapping calendars, a changed filter behind the same link, a visitor's link equals the API, hostile texts that contain ICS lines; our own ICS output can be read back without loss; private events and e-mail addresses never appear |

Fixtures must not contain personal data. Anonymise real feeds before committing them.

## Pull request checks

Each check is a job in `.github/workflows/ci.yml`. `all-checks` succeeds only if every job did.

| Job | Command |
|---|---|
| `format` | `pnpm format:check` |
| `lint` | `pnpm lint` |
| `types` | `pnpm typecheck` |
| `licenses` | `pnpm licenses:check` |
| `migrations` | `pnpm db:check`: the migration files are intact and connected |
| `unit` | `pnpm test:unit` |
| `integration` | `pnpm test:coverage`: integration tests, and the coverage of unit and integration tests together |
| `build` | `pnpm build` |
| `e2e` | `pnpm test:e2e` |
| `deployment` | `pnpm test:chart` and `pnpm test:deployment` |

`pnpm check` runs the same checks locally, except `pnpm test:deployment`.

Coverage leaves out files that only run in a separate process: the worker's `main.ts` and Next.js files such as `page.tsx`. Keep logic out of them.
