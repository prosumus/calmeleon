# Architecture

calmeleon is one repository and one container image that runs as two processes: a **web** process (Next.js: UI, REST API, ICS output) and a **worker** (fetching and processing). PostgreSQL stores the data and the job queue, so no other service is needed.

```mermaid
flowchart LR
  S[ICS sources] -->|HTTP| W[worker]
  W <--> DB[(PostgreSQL<br/>data + job queue)]
  N[web<br/>Next.js] <--> DB
  N --> V[Website]
  N --> F[ICS feeds]
  N --> A[REST API]
  E[Editors] -->|login| N
```

## Stack

Versions were checked on 2027-01-01. "Tried" means the packages were installed and run together on Node.js 26 in a throwaway project: a Next.js production build in standalone mode with HeroUI and next-intl, and a Prisma 8 migration with queries against PostgreSQL 16.

| Part | Version | Tried | Note |
|---|---|---|---|
| Node.js | 26 LTS | yes | Prisma 8 needs 22.18+, 24.11+ or 26+ |
| TypeScript | **6.0.x**, not 7 | yes | 7.1 is current, but `typescript-eslint` 8.79 requires `<6.1.0` |
| Next.js / React | 16.5 / 19.3 | yes | App Router |
| Prisma ORM | 8.0 | yes | Generally available for PostgreSQL only; PostgreSQL 15 or newer |
| PostgreSQL | 18 | yes | Community support until November 2030 |
| Tailwind CSS | 4.3 | yes | |
| HeroUI | `@heroui/react` 3.2 | yes | Needs Tailwind 4 and React 19; also needs `react-aria`, `react-aria-components` and `@internationalized/date` |
| next-intl | 4.17 | yes | UI texts, German only for now |
| pg-boss | 12 | yes | Job queue in PostgreSQL |
| ical.js | 2.2 | yes | Parsing and writing ICS; MPL-2.0, usable as a dependency of an MIT project |
| rrule-temporal | 2.4 | yes | Dates of recurring events |
| Zod | 4.6 | yes | Validation |
| re2js | 2.13 | yes | Regular expressions in rules, without catastrophic backtracking |
| `onnxruntime-node` | 1.31 | yes | Runs the language model for suggestions, on the CPU |
| Better Auth | 1.7 | yes | Login; see the note below |
| Vitest | 5.1 | yes | See [testing](testing.md) |
| Playwright | 1.66 | yes | With `@axe-core/playwright` for accessibility |
| Testcontainers | 12.2 | no | See [testing](testing.md) |
| ESLint | 10 | yes | With `typescript-eslint` and the Next.js and React Hooks plugins; `eslint-config-next` does not support ESLint 10 |
| tsdown | 0.23 | yes | Bundles the worker |

More libraries are listed in the next section.

**Better Auth and Prisma 8.** Better Auth's own Prisma adapter supports Prisma 5 to 7, so `@prisma/orm-better-auth` stores its data. With pnpm the two install side by side without an override, because `better-auth` belongs to `apps/web` and `prisma` to `packages/db`. Both must load the same copy of `@better-auth/core`: after an update run `pnpm dedupe`; a test in `rights.test.ts` checks it.

## Libraries instead of own code

Use a maintained library wherever one does the job; the criteria are in [CONTRIBUTING](../CONTRIBUTING.md#libraries). "Tried" means a short trial on 2027-01-01.

| Task | Library | Tried |
|---|---|---|
| ICS parsing and writing | `ical.js` | yes |
| Dates of recurring events | `rrule-temporal` | yes |
| Downloading feeds: timeouts, redirects | `got` | yes |
| Windows names of time zones | `windows-iana` | yes |
| Time zone definitions in ICS output | `timezones-ical-library` | yes |
| Blocking internal addresses | `request-filtering-agent` | yes, IPv4, IPv6 and `localhost` |
| REST routes, validation, OpenAPI document | `hono` with `@hono/zod-openapi`, mounted in a Next.js route | yes |
| Text similarity | `fuzzball` | yes |
| Safe regular expressions | `re2js` | yes |
| YAML | `yaml` | yes |
| Permissions | `@casl/ability` | yes |
| Login | `better-auth` with `@prisma/orm-better-auth`, see above | yes |
| Limits for failed logins | `rate-limiter-flexible`, with `ipaddr.js` for the addresses | yes |
| Jobs, schedules, retries | `pg-boss` | yes |
| Language model | `onnxruntime-node`, with `@huggingface/tokenizers` to split the texts | yes |
| Calendar month view | `@fullcalendar/react` | yes |
| Map | `maplibre-gl` | yes |
| Links in descriptions | `linkify-react` | yes |
| Graphical rule editor | `react-querybuilder`, `@react-querybuilder/dnd`, see [rules](rules.md#graphical-editor) | yes |
| Custom expressions in rules | `@marcbachmann/cel-js`, see [rules](rules.md#custom-code-for-special-cases) | yes |
| Filter state in the URL | `nuqs` | yes |
| Forms | `react-hook-form` | no |
| Finding hard-coded UI texts, missing and unused message keys | `eslint-plugin-i18next`, `@lingual/i18n-check` | yes |
| Backups in S3 | `@aws-sdk/client-s3` | yes |
| Logs, metrics | `pino`, `@prometheus-io/client` | yes |
| Import boundaries between packages | `eslint-plugin-boundaries` | yes |

**What remains own code**, because it is the product itself or only a few lines:

- the order and meaning of the rule sections, on top of Zod, CEL, `re2js` and `fuzzball`. General rule engines bring their own format, which would replace the readable one in [rules](rules.md).
- grouping duplicates and merging their fields
- choosing the nearest events for suggestions, a dot product over stored vectors

## Repository layout

```
apps/web          Next.js: UI, /api/v1, /feeds
apps/worker       Scheduler and sync jobs
packages/core     Parsing, rules, matching, merging: pure functions, no I/O
packages/ml       Language model and suggestions, behind an interface
packages/db       Prisma contract, migrations, repositories
packages/pipeline Builds and stores the published events; used by web and worker
deploy/helm       Helm chart
docs              Documentation
```

`packages/core` must not import Prisma, Next.js or network code. That keeps the rules and matching logic testable without a database, and `packages/db` is the only place that knows Prisma. pnpm workspaces tie the packages together, and lint enforces who may import what.

The packages export their TypeScript source and are not built on their own. Next.js compiles them into the website (standalone output) and tsdown into the worker (`dist/main.js`).

## Sync pipeline

```mermaid
flowchart LR
  F[Fetch] --> P[Parse] --> R[(Store<br/>source events)]
  R --> M[Apply rules] --> D[Match<br/>duplicates] --> G[Merge] --> E[(Published<br/>events)]
  D -->|uncertain| Q[Review list]
```

1. **Fetch.** Conditional request (`ETag`, `Last-Modified`) with a timeout and size limit. Unchanged content ends the run. Both values are stored only after the run has succeeded; otherwise the next run would skip a file that was never processed. A feed that is not valid UTF-8 is read in the encoding the server names, otherwise as Windows-1252.
2. **Parse.** `parseFeed` in `packages/core` cuts the file into events and lets ical.js read each one. A faulty event is skipped and listed in `problems`; a faulty file throws `FeedFormatError`, which fails the run and changes nothing. See [reading ICS](#reading-ics).
3. **Store.** Each event is saved as delivered, keyed by source, `UID` and `RECURRENCE-ID`, with a content hash. The hash leaves out `raw`, because many servers write a new `DTSTAMP` at every request. This layer is never edited, except that attendees are dropped. A run stores everything together with its counts, or nothing.
4. **Apply rules.** The active rule set filters, normalises and assigns the organiser. `createRuleEngine` in `packages/core` prepares a rule set once and then runs it for each event; see [rules](rules.md).
5. **Match.** Events from different sources are compared; see [rules](rules.md#duplicates).
6. **Merge.** One published event is built per group, taking each field from the source with the highest priority that has it. Editors' corrections are applied last.

`runPipeline` in `packages/core` does steps 4 to 6 as a pure function. `publishEvents` in `packages/pipeline` loads its input, gives the results their IDs and saves what differs from the last time, in one transaction. Before saving it puts the editors' corrections in the place of the derived values (`applyCorrections` in `packages/core`).

**Places and organisers of feeds.** Before the rules run, `updateFeedRecords` in `packages/pipeline` stores every place, organiser and co-organiser that a feed names by a UID, with everything the feed says about it (`packages/core/src/feed-records/`).

- A UID means the same in all sources. If sources differ, each value comes from the source with the highest priority that has one, and then from the latest event.
- Every run updates the records. They stay when no event names them any more. What has no UID gets no record.
- Only admins see them, because e-mail addresses and phone numbers are personal data.
- The link to a place decides before the text of the location. The link of the main organiser to its organisation decides after the rules and before the default unit of the source.

**Places and organisations from feeds.** Then `createFromFeeds` in `packages/pipeline` gives each record that has none a managed place or an organisation. The decisions are pure functions in `packages/core/src/feed-records/`: `createPlacePlanner` and `planUnit`.

- **Places** get a country, a town and a building. The town comes from the postcode and the name behind it, or is one that already exists. The country is named in the address, or is that of a town that already exists. A missing country or town is made as well.
- **An existing place** is linked if its name matches in the same town and its address does not contradict. An organiser is linked to any place with its address.
- **Organisers** become organisations at the top of the tree, where nobody has inherited rights. The only organisation with the same name is linked instead. Co-organisers are treated alike, but do not decide to whom an event belongs. The place of an organiser comes from `X-ORGANIZER-ADDRESS`, or from `GEO` if its accuracy is `ORGANIZER`. Its events do not get this place.
- **Nothing is guessed.** What is not certain stays open and is listed first in the administration. If the installation has a key for Google, `AddressQuery` keeps what the worker shall look up (`apps/worker/src/geocoding/feed-address-jobs.ts`): each address once, at most 200 a day, and only if the feed gives a complete address or coordinates. The answer counts if it is unambiguous and in the town that the feed names.
- **People have the last word.** `placeLink` and `unitLink` say how a record came to its link. Once one is set, the pipeline leaves it alone, so a place or an organisation that somebody deleted does not come back. Edited places and organisations stay as they are; only e-mail, phone and website follow the feed until somebody changes them.
- **Only public events** create something, because everybody can see places and organisations. E-mail, phone and website are only shown in the administration.

**Places.** After the rules, `createPlaceFinder` in `packages/core/src/places/find-place.ts` looks for a managed place in the text that an event has as its `location`:

- It knows the names, further names and addresses of all places, and compares whole words without regard to case and punctuation.
- A place is assigned only if it is certain: its town is named as well, or no word is left over that could mean another one. A room needs its building. If only the town or the building is certain, the event gets that.
- The short name and the address that a feed gives (`X-LOCATION-SHORT`, `X-LOCATION-ADDRESS`) can make the place certain or more precise. They never lead to another place than the one the text names for certain, and a decision about the text counts more.
- An event without a text gets the place of its source (`defaultPlaceId`), if there is one. It is never the address of an organisation.
- Everything else waits under "Orte" in the administration, with a suggestion. An admin decides what a text means, or that it means no place. The decision (`PlaceDecision`) counts for all events with this text, also later ones, and can be undone. Texts for which only the town is known are listed too.
- In a merged event, the place that a source names counts more than the one a source stands for.
- Editors can correct the place of an event. If they correct only the text, the place is looked up again.

Steps 4 to 6 read only stored data. A rule change therefore re-runs them without fetching anything, and a preview runs the same code without saving.

`previewRuleSet` and `activateRuleSet` in `packages/pipeline` do this for a version of the rules. A decision about a possible duplicate also builds the events again in its own transaction (`apps/web/src/server/duplicates.ts`).

The website calls the functions for rule sets through `apps/web/src/server/rule-sets.ts`, which checks that the user is an admin and writes the audit log. Both run within the request: with 50,000 source events a preview takes several seconds, and an activation that changes nearly every event up to a minute.

After every run, a separate job computes the vectors and renews the [suggestions](machine-learning.md#how-it-works). If it fails or is switched off, syncs and published events are unaffected.

`createSourceSync` in `apps/worker/src/sync/` does steps 1 to 3 for one source, and `planImport` in `packages/core` decides what changes.

**Removed events.** If a future event is missing from a complete, valid download, it is marked as removed. Past events stay, because many feeds export only the future. A series counts as future until its last date has ended. An event that returns is present again.

**Held runs.** If more than half of a source's future events vanish at once, the run is held for an editor to confirm. Nothing of it is stored, not even its new events: when a server gives all its events new identifiers, they would otherwise appear twice. Every following run is held too, until the events are back or the editor confirms. Confirming starts a sync with `acceptedRemovals`, the number of removals the held run reported. If even more are missing by then, it is held again.

**Run history.** Each run has a `SyncRun`, with counts or an error. The error starts with a stable code such as `timeout: …`, which the UI translates, and never contains the source's URL. A held run has the counts of what it would have done. What the parser reported in `problems` is so far only logged and counted in `skipped`.

**Changed sources.** Changing the link or the time zone of a source forgets `ETag` and `Last-Modified`, so that the next run reads the whole file again. After a change to the parser the same is needed for all sources.

**Corrections by editors.** A correction is stored per event and field, apart from the source events, and survives later syncs. If the source changes a corrected field, the correction stays and the editor is shown the difference, until the editor confirms the correction or removes it. Removing it brings back the source's value. Each of these changes builds the published events again in its own transaction (`apps/web/src/server/events.ts`).

| Field | What can be corrected |
|---|---|
| Title, description, text for the place, link, organiser's name, categories, status | Everything; the title cannot be emptied |
| Time | Start, end and whether it lasts all day. Not for a series, because its rule and the dates of its exceptions count from its start |
| Visibility | A public event can be hidden. An event its source keeps private cannot be published |
| Unit | Any unit, with rights on the old and the new one. Undoing it needs both as well |
| Place | Any managed place, or none |

- A correction that cannot be used has no effect but is kept, for example if its unit was deleted or the event has become a series.
- A correction of a series also counts for its changed occurrences, unless their source says something else in this field or they have a correction of their own.
- A correction belongs to the published event, so it follows the [identity](#sync-pipeline) below. If a corrected event is merged into an older one, its corrections rest until the merge is undone. This also holds for a hidden event.
- Duplicates are searched before the corrections, so a correction never changes which events belong together.

**Schedule.** Every minute a job looks for sources that are due and queues one job for each (`apps/worker/src/sync/sync-jobs.ts`). Whether a source is due follows from its run history, so a changed interval counts at once and nothing has to be kept in step.

| Last run | Next run |
|---|---|
| None | At once |
| Anything but failed | After the source's interval |
| Failed | After 5 minutes, then 10, 20, 40 and so on with each further failure, up to 6 hours. A source with a shorter interval starts with that, one with a longer interval ends with it |

`queueSync` starts a sync at any other time, also for a paused source, and is where a confirmation of a held run goes. It returns `false` if a sync of that source is already waiting or running. Editors use it with the buttons on the page of a source; a changed link or time zone uses it by itself.

**Shutdown.** The worker stops downloads at once, and their jobs go back to the queue; a run that is already storing finishes. If a worker dies, its jobs are noticed by their missing heartbeat and run again after a minute or two. The unfinished run is then closed as `interrupted`.

**Job queue.** pg-boss keeps its tables in the schema `pgboss` of the same database, and the worker creates and updates them when it starts. Prisma's migrations do not touch them.

**Jobs from the website.** `packages/db/src/job-queue.ts` holds what both processes agree on: the names of the queues, their data, `queueSync` and `queuePublish`. The website opens the queue with `openJobQueue`, which only sends. It never creates tables, runs schedules or does jobs. Until the worker has started once, and while the database is away, sending fails with `JobQueueUnavailableError`. What the user asked for directly then shows an error. A request that only follows a saved change goes through `ifPossible`, which logs the failure and lets the change stand, because the hourly run catches up.

**Testing a link.** Before a source is saved, an editor can try its link. The website never fetches feeds itself: it queues a job in `test-feed`, the worker downloads and reads the file with the same code as a sync, stores nothing, and returns the number of events, the first few of them or the error. The website waits up to 45 seconds and then deletes the job, because the link can contain a private token.

**Publishing.** Every sync that stored something queues a job for steps 4 to 6 (`queuePublish`, done in `apps/worker/src/publish/`). It always works on all events, because one new event can change which others belong together. Changes that come in while it waits share one run. It also runs at every start of the worker and once an hour, in case a worker died between storing and queueing. The website queues it after changes to a source or a unit that can affect published events. In a trial with 50,000 source events, half of them duplicates, a run without changes took 4 seconds, the first one 8, and one that changed all 25,000 published events 40; syncs wait for it before they store.

**Identity.** Which stored event a result continues is decided by `assignEventIds`: of merged events the oldest stays, and a split one stays with the source event it was first made for (`originId`). An event without source events is *withdrawn*, not deleted: it keeps its ID and its corrections, and gets them back when the event returns or a merge is undone. Only events whose source was deleted are deleted.

**Concurrency.** At most one sync per source runs at a time, and publishing takes a PostgreSQL advisory lock. Running a second worker is safe.

**Recurring events.** The series is stored with its rule and its exceptions. Occurrences are expanded for a rolling window (3 months back, 18 months ahead) into their own table, which the website, API filters and matching use. ICS output contains the series, not the expansion.

`expandSeries` in `packages/core` calculates the dates:

- They keep their local time when the clocks change. A date whose local time is skipped by the change does not take place.
- Every occurrence lasts exactly as long as the first one.
- A rule that is not valid, or that would take too long to calculate, adds no dates; the start and the additional dates remain. One event has at most 2,000 dates in a window.

**Keeping them current.** `updateOccurrences` in `packages/pipeline` has to run in the transaction that changes an event, and a nightly job moves the window for all events. Both write only the differences. Single events have one occurrence, so that one table answers what takes place when; an event outside the window has none.

**Changed occurrences** are events of their own with an occurrence of their own. The series leaves out their original date for good: a Monday that was moved to the Friday before does not come back when the window reaches it. It returns only when the changed occurrence is gone.

### Reading ICS

Feeds often break the standard. What happens then:

| In the feed | Result |
|---|---|
| The end of the file is missing, or it has events but none is readable | The file is refused |
| An event is not valid or has no usable start | Skipped. It must not count as removed, because it is still in the feed |
| No `UID` | One is made from start and title. Changing either makes it a new event |
| The `UID` has more than 500 characters | Skipped. It is part of a database key, whose size is limited |
| NUL characters | Left out, because PostgreSQL cannot store them |
| The same `UID` and `RECURRENCE-ID` twice | The higher `SEQUENCE` is kept, then the later change, then the later one in the file |
| The end is before the start | The end is ignored |
| An all-day event ends on the day it starts | It lasts that day |
| `CLASS` has an unknown value | Private, as the standard asks |
| A single additional date has its own duration, or a change applies to "this and all following" dates | The duration is ignored; only that one date changes |

`problems` reports all of this except the one-day event and `CLASS`. They belong in the source's run history.

**Time zone names** are resolved in this order: IANA name, IANA name behind a prefix (`/mozilla.org/…/Europe/Berlin`), Windows name, location named in the file's own definition (`VTIMEZONE`). The runtime then supplies the rules. If the name stays unknown but the definition behaves like the source's default zone, that zone is used. Otherwise its offset at the start of the event applies, which is wrong for a series that crosses a clock change and is therefore reported. Without any definition the default zone applies, also reported.

**Event type.** `SourceEvent` in `packages/core` is the form in which events pass from the parser to storage, rules and matching. All its values are plain JSON.

**Further fields.** `readFurtherFields` in `packages/core/src/ics/` reads what some feeds say beyond the standard: short name, UID, e-mail, phone and web address of the organiser and the co-organisers, short name, UID and address of the place, and `GEO` with its accuracy. [Rules](rules.md#further-fields-of-a-feed) lists the properties. All other properties are kept as texts in `properties`, so that a rule can name any of them, except participants, files and dates. None of this is public except exact coordinates: an event without a managed place keeps them in `latitude` and `longitude`, for the map. That leaves out `CITY` and `ORGANIZER`, which are not where the event is, and events whose place a rule or an editor changed.

ICS has no way to say which properties belong to the same co-organiser. Two orders are understood: each `X-CO-ORGANIZER` followed by its details, or all names and then as many of each detail. If a detail could belong to several co-organisers, it is left out.

**New fields.** Whoever adds a field to `SourceEvent` increases `FEED_READER_VERSION`. Each source stores the version with which its file was last read (`readerVersion`), and the next sync after an update reads the file again even if the server would say that nothing changed. Events that the feed no longer contains keep the old form; `fromRow` in `packages/db` fills in the missing fields as empty.

**Time.** Instants are stored in UTC together with the original time zone. All-day events are stored as dates and never converted. Times without a zone use the source's default.

## Data model

| Model | Purpose | Key fields |
|---|---|---|
| `OrgUnit` | Organisation or sub-unit | `slug`, `name`, `parentId`, `address`, `latitude`, `longitude`, `mapUrl`, `coordinatesFromGoogle`, `googlePlaceId`, `email`, `phone`, `website` |
| `Place` | Country, city, building or a part of one | `kind`, `name`, `parentId` (unique together with the name), `aliases`, `address`, `latitude`, `longitude`, `mapUrl`, `coordinatesFromGoogle`, `googlePlaceId`, `email`, `phone`, `website` |
| `PlaceDecision` | What an admin decided about a text for the place | `text` (unique, as `locationKey` makes it), `original`, `placeId` (empty: no place), `decidedBy` |
| `FeedPlace` | A place that feeds name by a UID | `uid` (unique), `name`, `shortName`, `address`, `latitude`, `longitude`, `accuracy`, `placeId` (its managed place), `placeLink` (`matched`, `created` or `decided` by an admin) |
| `FeedOrganizer` | An organiser that feeds name by a UID | `uid` (unique), `name`, `shortName`, `email`, `phone`, `url`, `address`, `latitude`, `longitude`, `unitId` and `unitLink` (its organisation), `placeId` and `placeLink` (where it is) |
| `AddressQuery` | An address or a position from a feed to look up | `query` (unique), `answeredAt`, `answer` (empty: nothing certain) |
| `Source` | One ICS link | `slug`, `ownerUnitId`, `url`, `enabled`, `intervalMinutes`, `priority`, `defaultUnitId`, `defaultPlaceId`, `timeZone`, `etag`, `lastModified`, `readerVersion`, `publishPermission` |
| `SyncRun` | Log of one sync | `sourceId`, `outcome`, counts, `error` |
| `SourceEvent` | Event as delivered | `sourceId` + `uid` + `recurrenceId` (unique), `raw`, `data`, `contentHash`, `removedAt`, `eventId` |
| `Event` | Published event | `title`, `startsAt`, `endsAt`, `allDay`, `startsOn`, `endsOn`, `timeZone`, `location`, `categories`, `unitId`, `placeId`, `status`, `visibility`, `recurrence`, `seriesId` + `recurrenceId` (unique), `withdrawnAt`, `originId`, `sourceValues` |
| `EventCorrection` | Editor's value for one field of an event | `eventId` + `field` (unique), `value`, `sourceValue`, `editedBy` |
| `EventOccurrence` | Expanded date of an event | `eventId` + `startsAt` (unique), `endsAt`, `startsOn`, `endsOn` |
| `PossibleDuplicate` | Pair of source events that waits for an editor | `firstId` + `secondId` (unique), `reason`, `rule`, `similarity` |
| `MatchDecision` | Editor's "same" or "different" for two source events | `firstId` + `secondId` (unique), `verdict`, `reason`, `decidedBy` |
| `EventEmbedding` | Vector of an event for [suggestions](machine-learning.md) | `eventId` + `model` (unique), `textHash`, `vector` |
| `Suggestion` | Suggested unit, category or duplicate | `eventId` + `kind` + `value` (unique), `score`, `model`, `basedOn`, `status`, `decidedBy` |
| `SuggestionSetting` | Whether a kind of suggestion is on, its limits and its last check | `kind` (unique), `isEnabled`, `requiredDecisions`, `requiredPrecision`, `checked`, `right`, `checkedAt` |
| `RuleSet` | Version of the rules | `version`, `document`, `status`, `activatedAt` |
| `PublishedCalendar` | A named filter with its own ICS link; any number of them | `ownerUnitId`, `slug`, `name`, `filter`, `enabled` |
| `UnitMembership` | Editing right of a user on a unit and everything below it | `userId` + `unitId` (unique), `grantedBy` |
| `User`, `Session`, `Account`, `Verification` | Users and login | `username` (unique), role, `lockedAt`, password hash, hash of a link |
| `ApiToken`, `AuditLog` | Access for programs, traceability | token hash, actor, action |

All models are defined in [`contract.prisma`](../packages/db/prisma/contract.prisma), together with the checks the database enforces.

- **Names in rules.** A unit's `slug` is unique below its parent, so a unit is named by its path, such as `example-org/music`. A source's `slug` is unique.
- **Places** form one tree that all units share. `packages/core/src/places/place-tree.ts` decides which kind can be below which: a country is at the top, a city below it, a building in a city or area, and floors, rooms and areas in a building in any depth. Floors are optional. Only buildings and areas have an address, coordinates and a link to Google Maps of their own; what is inside takes them over.
- **Addresses of organisations** have the same four fields as those of places, but are texts of their own and no places: no event gets one as its place. A unit without coordinates has those of the unit above it. `nearestPosition` in `packages/core/src/places/address.ts` finds the coordinates for both.
- **Looking up addresses.** The website queues a job and waits for the answer, as for testing a link, because only the worker may reach the internet and has the key. `createGeocoder` in `apps/worker/src/geocoding/` asks the Google Geocoding API. It removes the coordinates unless the installation [keeps them](installation.md#looking-up-addresses). Nothing is stored before the editor saves the form. The worker itself also looks up [places and organisers of feeds](#sync-pipeline). `coordinatesFromGoogle` and `googlePlaceId` record the origin; `withOrigin` resets them when somebody enters others.
- **Rule sets.** A version is never changed after it is saved. Activating one archives the version before it, and the database allows only one active version.
- **Source events** keep the delivered `VEVENT` in `raw` and the parsed fields as JSON in `data`. `recurrenceId` is an empty text instead of `NULL` for the event itself, because a unique key treats two `NULL` values as different.
- **Times of published events.** `startsAt` and `endsAt` are always set, so one column sorts and filters all events. For an all-day event `startsOn` and `endsOn` (exclusive) hold the real dates, and the instants are only midnight in `timeZone`.
- **Withdrawn events** (`withdrawnAt`) have no source event at the moment. Nothing may show or publish them, and they have no occurrences.
- **Titles** of published events are empty if no source has one.
- **Series.** A changed occurrence is an `Event` of its own with `seriesId` and `recurrenceId`.
- **Corrections.** `sourceValue` is the value of the source when the editor made or confirmed the correction, which shows later changes. An empty `value` means that the editor cleared the field. The value of `time` contains all dates and the zone. `Event.sourceValues` holds what the sources say now in the corrected fields, so the page needs no run of the pipeline to compare.
- **Deleting.** A unit cannot be deleted while it has sub-units, sources or published calendars. A source takes its source events and runs with it. A deleted user's decisions and audit entries stay without a name.
- `User`, `Session`, `Account` and `Verification` have the names and columns Better Auth expects. It insists on an e-mail address, so `User.email` holds one that cannot exist; never show or use it.

Identifiers are UUIDs. An `Event` keeps its ID when its members change, as long as one of them remains, because that ID is the `UID` subscribers see.

Two differences from Prisma 7 matter here: `uuid()` belongs in `@onCreate(uuid())`, not `@default`, and `upsert` names its unique key in `conflictOn`.

## REST API

Base path `/api/v1`, JSON, described by an OpenAPI document at `/api/v1/openapi.json` that is generated from the same Zod schemas that validate requests. The routes are written with Hono in `apps/web/src/api` and mounted in one Next.js catch-all route. So far there are the public endpoints, which need no login, and those to manage sources, units and published calendars.

| Endpoint | Access | Purpose |
|---|---|---|
| `GET /events`, `GET /events/{id}` | public | Filter by `from`, `to`, `calendar` and the [filter fields](#filters-and-ics-links) |
| `GET /units`, `GET /places`, `GET /calendars` | public | Organisation tree, places, published calendars |
| `PATCH /events/{id}`, `DELETE /events/{id}/corrections/{field}` | editor | Correct an event, undo a correction |
| `/sources`, `/sources/{id}`, `POST /sources/{id}/sync`, `GET /sources/{id}/runs` | editor | Manage and trigger sources |
| `POST /units`, `/units/{id}` (write) | editor | Manage units |
| `POST /places`, `/places/{id}` (write) | admin | Manage places |
| `/rule-sets`, `POST /rule-sets/{id}/preview`, `POST /rule-sets/{id}/activate` | admin | Edit, test and activate rules |
| `GET /matches`, `POST /matches/{id}/decision` | editor | Review duplicates |
| `GET /suggestions`, `POST /suggestions/{id}/decision` | editor | Accept or reject suggestions |
| `POST /calendars`, `/calendars/{id}`, `GET /calendars/editable` | editor | Published calendars and their filters, also those switched off |
| `/users`, `/units/{id}/members` | admin | Users and their rights per unit |
| `/api-tokens` | editor | Own tokens; admins see all |

- "Editor" always means: with rights on the unit concerned, as defined in the [concept](concept.md#roles-and-rights). Without them a change is answered with `403`, and reading with `404`. Administration lists contain only what the user may edit.
- `GET /events` has one entry for each date on which an event takes place, by start, within the [stored window](#sync-pipeline). `from` and `to` are days or moments. All dates of a series have the `id` of the series; a changed date is an event of its own with `seriesId`.
- An event has its managed `place` with the address, the coordinates and a link to a map, next to `location`, which is what the source wrote.
- Long lists use cursor pagination (`limit`, `cursor`, `nextCursor`). `/units`, `/places` and `/calendars` answer with everything.
- Answers have an `ETag` and may be stored, but not used without asking again, because an event can become private at any time.
- Errors use `application/problem+json` ([RFC 9457](https://www.rfc-editor.org/rfc/rfc9457)) with a stable `code`. Messages are in English; the UI translates by code.
- Writes need a login session or an API token. `requireCaller` in `apps/web/src/api/caller.ts` checks this before anything else. With a session, the `Origin` has to be the website itself, because browsers add the cookie by themselves.
- The routes for editors are in `editor-routes.ts` and call the service functions of the administration, so both follow the same rules and write the same audit log.
- Editors name units and sources by their `id`, also in filters, because paths change when a unit is renamed. `PATCH` changes only the fields that are sent. An unknown field is an error.
- Breaking changes get a new base path.
- UI server components call the same service functions directly rather than going through HTTP.

### Filters and ICS links

All ICS links are views of the same cleaned and merged events. Each link has its own filter, and one event can appear in several links, always with the same `UID`.

| Link | Created by | Use |
|---|---|---|
| `/feeds/{slug}.ics` | Editors, as a published calendar | Permanent, named links, for example one per department |
| `/feeds/events.ics?unit=…&category=…` | Visitors, from the filter they have set on the website | Personal subscription; nothing is stored |

| Filter field | Matches |
|---|---|
| `unit` | Organisation or sub-unit, including everything below it |
| `category` | Category of the event |
| `source` | Source the event came from; only in published calendars |
| `place` | Managed place, including everything inside of it |
| `location` | Text in what the source wrote, or in a name or the address of the managed place |
| `q` | Text in title or description |

- Several values in one field mean "or", different fields mean "and". Every field can also exclude: `-unit`, `-category` and so on.
- The website, the REST API and both kinds of link use the same filter code, so the same filter always gives the same events.
- Changing the filter of a published calendar keeps its link. Events that no longer match disappear from it.
- An unknown field, unit or place is an error, not an empty or unfiltered calendar. A category without events is not an error, because categories come from the feeds and can be missing for a while.
- Texts are compared without regard to case, and ß equals ss. `category` must be the whole name; `location` and `q` also find parts of words.

The filter is defined in `packages/core/src/filter`. Stored filters hold the IDs of units, sources and places, so that they survive a new name; addresses hold the paths of units and the IDs of places. `publicEvents` in `packages/db` evaluates filters in SQL. In a trial with 50,000 events a page took about 0.3 seconds, and 0.9 with a search in all texts.

**What is public.** `publicEvents` is the only way to the events for the website, the API and the ICS links. It leaves out an event if it is withdrawn or not public, if one of its sources has no `publishPermission`, or if the series it belongs to is left out.

**Places in public.** `createPlaceDirectory` in `packages/core/src/places/public-place.ts` prepares a place for everybody: the names up to the town, and the address, the coordinates and the link of the nearest place around it that has them. Without a stored link it makes one that searches the coordinates or the address in Google Maps, which needs no key and sends nothing until somebody follows it. `publicEvents` adds the place to each event, and `where`, the line that people read: the place, and in brackets what the source wrote if that says more. If only the town is known, the text of the source is shown.

**ICS output.** `writeFeed` in `packages/core` writes the file, and `apps/web/src/api/feeds.ts` answers the links. Feeds support `ETag`. The organisation path is given in `CATEGORIES` and in `X-CALMELEON-UNIT`, since ICS has no standard field for it. `LOCATION` has the place with its address, `GEO` its coordinates. The link to the map is the `ALTREP` of `LOCATION` and, because few programs show that, also at the end of the description. Events marked `PRIVATE` or `CONFIDENTIAL` are never published. Cancelled events stay in the feed as `STATUS:CANCELLED` so that subscribers are told.

- A feed has the events of the stored window, like the API. A series comes as a whole, with its rule and its changed occurrences.
- The `UID` is the `id` of the event in the API. A changed occurrence has the `UID` of its series and a `RECURRENCE-ID`. If the filter selects only the changed occurrence, the feed has it without the series.
- A series leaves out (`EXDATE`) the original dates of changed occurrences that are private or do not match the filter.
- Times keep their zone, whose definition is included. An organiser has a name but never an address, written as `invalid:nomail`.
- Rules that repeat by the minute or second are left out, and only the start remains.
- A published calendar takes no filter parameters, and the slug `events` is reserved for the visitors' link.

In a trial with 50,000 events, a feed with a thirtieth of them took 1 second and one with all of them 6 (42 MB). Nothing is cached yet.

## User interface

| Area | Pages |
|---|---|
| Public | Calendar as list, month and map, filter by unit, event page, subscribe dialog |
| Administration | Events with corrections, sources with run history, organisation tree, graphical rule editor with preview, duplicate review, suggestions, published calendars, users, rights and tokens |

- HeroUI 3 components with Tailwind for layout. HeroUI 3 works without a provider component and differs from version 2, which most examples online still show.
- HeroUI links and menus change the page through the Next.js router, which `ClientRouter` in the root layout hands to them.
- Logo and colours are described in [Logo and colours](brand.md). Colours that differ from HeroUI are set in `apps/web/app/globals.css`. There is only a light theme so far.
- Accessibility target is WCAG 2.2 AA, checked automatically in the end-to-end tests.

**Public calendar.** `/` shows the events as a list (`view=list`, 50 dates per page from today on) as a month (`view=month&month=2027-03`) or on a map (`view=map`), and `/events/{id}` one event with all its sources.

- The address holds the whole view, so it can be passed on. The filter has the same parameters as the API. An address can also exclude; the page then says so and can reset it, but has no fields for it.
- The server chooses the events, also after a change of the filter. Unlike the API, the page ignores parameters it does not know, because others add them for their statistics.
- The dialog to subscribe offers the published calendars and a link for the current filter.
- An event in a series has one page for all dates. `date` in its address names the one that was chosen.
- A month shows at most 1,000 dates, and says when there are more.

**Map.** It shows every event from today on once, with its next date. `locateEvents` in `apps/web/src/calendar/event-locations.ts` decides where.

- The place of the event counts if it has coordinates; a room has those of its building. Its circle is filled.
- Otherwise the exact coordinates from a source count. The page shows them under the text that the source gives for the place.
- Without both the address of the event's organisation counts, or that of the nearest organisation above it that has coordinates. The page says that it is the address of the organisation, and its circle is white. It is only shown there and never stored as the place of the event.
- Events with the same position share a circle, and circles close to each other are grouped until the visitor zooms in.
- The list beside the map has everything that is on it. Choosing a circle leaves only its events in the list. Keyboards and screen readers use the list, and it stays when the map fails.
- Events without any position are counted and listed below the map.
- The map looks at the next 1,000 dates, and says when there are more.
- MapLibre draws the map. `map-canvas.tsx` loads it only in this view and only if there is something to show.
- The map itself comes from [OpenFreeMap](https://openfreemap.org/), which needs no key and has no limits, but gives no guarantee either. The names of OpenFreeMap, OpenMapTiles and OpenStreetMap must stay visible on it; MapLibre shows them by itself.

**Administration areas.** Each area has a folder in `apps/web/app/admin` and a block under `admin.areas` in the message file. `apps/web/src/admin/areas.ts` lists them in the order of the navigation. Areas without a feature yet show a placeholder. `isAreaOpen` in the same file closes some of them to everybody but admins.

| Folder | Area |
|---|---|
| `events` | Published events with a search, and a page for each with its corrections |
| `duplicates` | Duplicate review |
| `suggestions` | Suggested organisations and categories, and for admins their quality and limits |
| `calendars` | Published calendars |
| `sources` | Sources and run history |
| `units` | Organisation tree |
| `rules` | Rule editor and preview |
| `users` | Users and rights |
| `api-tokens` | API tokens |
| `audit-log` | The latest 200 changes by anybody, for admins |

**Sources and organisations.** The service functions are in `apps/web/src/server/sources.ts` and `units.ts`.

- The page of a source shows its state, the last 20 runs, the next events and its changes. While a sync is under way it refreshes itself.
- A held run shows how many events would vanish, and a button that confirms exactly this number.
- Short names (`slug`) are part of unit paths in rules. Renaming, moving or deleting a unit is refused if the active rules would then name a unit that does not exist.
- A unit can be deleted only when nothing is below it and no source belongs to it.
- A source can belong to no unit (`ownerUnitId` is empty). Then only admins see it. `ownerUnitId` decides who may change the source, not where its events go: they get their unit from the rules or from `defaultUnitId`.
- An event that gets no unit is published all the same, without an organisation. It is in every calendar whose filter does not ask for a unit. Admins find such events under "Ohne Organisation" in the list of events and can give them a unit there, or accept a suggestion.
- The audit log keeps only the server name of a link, never the link.

**Published calendars.** The service functions are in `apps/web/src/server/calendars.ts`.

- The form shows the next 20 dates that match its filter before anything is saved. The preview takes them from `publicEvents`, like the link itself, so it needs no rights.
- The name in the link is chosen once. Switching a calendar off makes its link answer `404` until it is switched on again.
- The filter can name any unit and any source. Names of sources without permission to publish are offered only to people who may edit them.
- A filter keeps units and sources that were deleted later, and the form shows them as no longer there. Dropping them silently could leave a filter without fields, which publishes everything.

**Languages.** Every UI text lives in `apps/web/messages/de.json` and is read through next-intl. Hard-coded texts fail the lint step, missing and unused keys fail a test, and unknown keys fail the type check. Dates and numbers go through next-intl's formatters with the named formats in `apps/web/src/i18n/formats.ts`, in the time zone `Europe/Berlin`. Adding a language then means a second message file, a way to pick the locale, and the decision whether it shows in the URL. Event content is not translated.

## Security

- **Fetching.** Only `http` and `https`; `webcal` links are fetched over `https`. Private, loopback and link-local addresses are refused after DNS resolution and again on each redirect, on the address actually connected to. Limits: 3 redirects, 30 seconds for everything together, 20 MiB after decompression. All of this is in `createFeedFetcher` in `apps/worker/src/feed/`, and nothing else may fetch a feed.
- **Event content is untrusted.** Descriptions are shown as text; only `http(s)` links become clickable.
- **Secrets in URLs.** Some ICS links contain a private token. Source URLs are visible only to people who may edit the source, are masked in logs down to the server name (`maskFeedUrl`), are not part of `FeedError` messages, and never appear in public output.
- **Map.** In the map view the browser of a visitor loads the map from `tiles.openfreemap.org`. OpenFreeMap, and Cloudflare for it, then receives the IP address, the address of the website without path or filter, and which part of the map is shown, but no events. No other page does this, and the map view says so. Whoever runs an installation should name it in their own privacy notice. See [what OpenFreeMap stores](https://openfreemap.org/privacy/).
- **Access.** See [login and rights](#login-and-rights). Changes by editors are written to the audit log.

## Login and rights

```mermaid
flowchart LR
  R[Request] --> I["identify()"]
  I -->|cookie| S[(Session)]
  I -->|API token| T[(ApiToken)]
  S --> A["Access: user,<br/>role, units"]
  T --> A
  A --> F[Service function] -->|"authorize()"| W[(Write and<br/>audit log)]
```

**Login.** People log in with user name and password; the settings are in the [README](../README.md#setting-up-the-login). Better Auth checks the password and keeps the sessions (`apps/web/src/server/auth.ts`). None of its own addresses is open. calmeleon's repositories write users and passwords, in one transaction with the audit log. The forms are in `apps/web/src/login/`.

- **First login.** While no admin has a password and is not locked, `/login` asks for the setup code and sets the password of `admin` (`setup.ts`). The code keeps strangers from taking over an installation that is already reachable.
- **Links.** A new user, or one whose password was reset, sets the password with a link. It works once and for 7 days, and a newer link replaces it. Its secret comes after the `#` of the address, which browsers do not send, so it appears in no server log. The database has only its hash.
- **Passwords** have 12 to 128 characters and are stored as scrypt hashes. A change ends all other sessions of the user, a reset ends all.
- **Locks.** A locked user loses all sessions at once and cannot use API tokens. Admins cannot lock themselves or reset their own password.
- **Limits.** Within 15 minutes, 30 wrong passwords, links or setup codes are allowed per address and 100 wrong passwords per user (`login-limits.ts`). Each web process counts on its own, so with two replicas up to twice as many get through.
- A session ends after 12 hours without being extended. IP addresses and browser names are not stored.
- These functions run before anybody is logged in, so they cannot call `authorize`: `logIn`, `setUpAdmin` and `setPasswordByLink`.

**Rights.** `packages/core/src/access/access.ts` holds all rules from the [concept](concept.md#roles-and-rights), built on CASL:

- `authorize(access, action, ...objects)` is called by every service function before it reads or writes, and throws `AccessDeniedError`. To move something, pass the object as it was and as it will be.
- `access.unitIds` contains the units given to the user and everything below them. It is read from the database at every request, so a withdrawn right or a moved unit counts at once.
- Lists are filtered with `isAllowed`, or in the query with `access.unitIds`.

**Pages.** Each page of the administration is made with `areaPage`, which asks for a login first. The layout cannot do that, because Next.js does not render it again when the page changes. Server actions call `requireSession` themselves.

**API tokens** are sent as `Authorization: Bearer calmeleon_…`. A token is 32 random bytes, stored as a SHA-256 hash and shown once. It acts as its owner with the rights the owner has at that moment. Everybody creates tokens only for themselves; admins see and revoke all. A token does not work while its owner is locked. A new password does not end it.

## Deployment on Kubernetes

The chart in `deploy/helm` installs calmeleon together with its own PostgreSQL; the [installation guide](installation.md) explains its use. The values of a particular installation do not belong in this public repository.

**Image.** One image, built by the `Dockerfile`, contains the website (`web/`), the worker with the migration command (`worker/`) and the migrations (`db/`). CI publishes it for every commit on `main` as `ghcr.io/prosumus/calmeleon:sha-<commit>`, and the newest also as `main`, for `linux/amd64` only.

| Object | Setting |
|---|---|
| Deployment `web` | 2 replicas, rolling update, liveness and readiness probes, disruption budget |
| Deployment `worker` | 1 replica, finishes the running job on shutdown. Answers the probes at `/health` on the port in `HEALTH_PORT` |
| StatefulSet `postgresql` | Official PostgreSQL 18 image, 1 replica, persistent volume, kept when the release is uninstalled. The application owns its database but is not a superuser |
| CronJob `backup` | Off by default. Daily `pg_dump`, 14 copies, stored in an S3 bucket |
| CronJob `restore` | Comes with `backup`, always suspended. A Job made from it restores a backup, then applies the migrations |
| CronJob `update` | Off by default. Installs the newest published version with Helm. Only it has rights in Kubernetes, and only in its namespace |
| Job `migrate` | One per revision: waits for the database, makes a backup if they are on, then applies the migrations. New `web` and `worker` pods wait for them in an init container |
| Service and `HTTPRoute` or `Ingress` | Selectable, neither by default; the chart assumes no specific controller, since [ingress-nginx was retired in March 2026](https://kubernetes.io/blog/2025/11/11/ingress-nginx-retirement/) |
| Secret | Generated at the first installation, then kept, also when the release is uninstalled; or an existing Secret |
| NetworkPolicy | Only the worker may reach the internet, and no private addresses. The website reaches only the database. Backup and restore reach every host on the port of the storage, because a policy cannot name a host. Only calmeleon's own pods reach the database |

- All pods meet the Pod Security Standard *restricted* and have a read-only file system.
- **Migrations** are applied by `worker/dist/schema.js migrate`, and `schema.js wait` waits for them. Both use `packages/db/src/migrate.ts`, which calls the library behind the Prisma CLI, because the CLI itself would add some 400 MB to the image. A database counts as ready if it ever had the schema of the version, so that the previous version still starts after an upgrade or a rollback.
- `migrate` is a normal Job and not a `pre-install` hook, because such a hook would run before the chart has created the database.
- One database replica means a short outage when its node fails or PostgreSQL is updated.
- **Backups.** An init container with the PostgreSQL image writes the dump, and `worker/dist/backup.js` from the image of calmeleon stores it in S3 (`apps/worker/src/backup/`), so neither image needs the tools of the other. Restoring empties the database and loads the dump in one transaction, and refuses while other connections of the application exist.
- Moving to a new PostgreSQL major version needs a dump and restore; the chart never does it by itself.
- The bundled database can be switched off in favour of an external one.
- Migrations must work with the previous application version, because both run during an upgrade. Removing a column takes two releases.
- All web replicas get the same `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` from the Secret, because the key in the public image is known to everybody. The build sets the commit as [`deploymentId`](https://nextjs.org/docs/app/guides/self-hosting#version-skew). Calendar pages and feeds are rendered per request, so no shared cache is needed in version 1.
- The web process gets the [settings of the login](../README.md#setting-up-the-login); `AUTH_SECRET` and `SETUP_CODE` come from the Secret.
- **Updates** come from inside the cluster, so that GitHub needs no access to it. The image contains the chart (`chart/`) and its own tag (`version`). An init container copies both from the tag `main`, and Helm installs them. CI moves that tag only forward, and only after all checks.
- **Metrics.** The worker answers `/metrics` next to `/health` (`apps/worker/src/metrics.ts`). The state of the sources and the queue is read from the database at each request, so nothing is lost when the worker restarts. Alerts are in `deploy/helm/templates/monitoring.yaml`. Those for backups rely on kube-state-metrics, because the worker knows nothing about the CronJob.
