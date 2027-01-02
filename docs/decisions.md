# Decisions

Add new decisions at the end. To change one, add a new entry and mark the old one as replaced.

**Given** means the project owner specified it. **Proposed** means it was chosen while writing the concept and can still be changed cheaply.

| # | Date | Decision | Status | Reason |
|---|---|---|---|---|
| 1 | 2027-01-01 | New development instead of adapting an existing tool | Given | No open source tool was found that combines ICS import, organiser rules, duplicates and publishing |
| 2 | 2027-01-01 | TypeScript, Node.js, Next.js, Prisma 8, PostgreSQL, Tailwind CSS, HeroUI, REST API, Kubernetes | Given | |
| 3 | 2027-01-01 | Code and documentation in English, UI in German, more languages later | Given | |
| 4 | 2027-01-01 | MIT licence | Given | Already in the repository |
| 5 | 2027-01-01 | Work is tracked in GitHub issues with GitHub's own statuses, from Backlog to Done | Given | |
| 6 | 2027-01-01 | Unit and integration tests for everything | Given | |
| 7 | 2027-01-01 | Everything is documented for agents and for repository users | Given | |
| 8 | 2027-01-01 | Separate worker process, same image as the web process | Proposed | Long fetches must not depend on web requests or web replicas |
| 9 | 2027-01-01 | Job queue in PostgreSQL (pg-boss) instead of Redis | Proposed | One service less to run; load is small |
| 10 | 2027-01-01 | Keep source events unchanged and derive published events from them | Proposed | Rule changes, previews and undoing merges need the original |
| 11 | 2027-01-01 | Rule sets in the database, edited as YAML in the UI | Replaced by 31 | Rules can change without a deployment; a form can follow on the same format |
| 12 | 2027-01-01 | TypeScript 6.0 instead of 7 | Proposed | `typescript-eslint` does not accept 7 yet; revisit when it does |
| 13 | 2027-01-01 | ical.js for reading, recurrence and writing | Replaced by 50 for recurrence | One library for all three; correct across daylight saving in a trial |
| 14 | 2027-01-01 | next-intl from the start, with German only | Proposed | Extracting texts afterwards costs more than keeping them apart from day one |
| 15 | 2027-01-01 | Login through OpenID Connect with Better Auth | Replaced by 71 | No own passwords; the combination with Prisma 8 is proven, see 57 |
| 16 | 2027-01-01 | Helm chart, PostgreSQL outside the chart | Replaced by 17 | Others can install it with their own values and database |
| 17 | 2027-01-01 | calmeleon is deployed together with its own PostgreSQL | Given | |
| 18 | 2027-01-01 | The chart runs PostgreSQL as a plain StatefulSet instead of through an operator | Proposed | Needs nothing preinstalled in the cluster; an operator is worth it once failover is needed |
| 19 | 2027-01-01 | Host names and values of an installation stay out of the repository | Proposed | The repository is public and the chart is meant for others too |
| 20 | 2027-01-01 | Cleaned events can be filtered and published through several ICS links | Given | |
| 21 | 2027-01-01 | Editors create named links; visitors can also subscribe to their own filter | Proposed | Both use the same filter, and visitor links need no storage |
| 22 | 2027-01-01 | Editing rights are given to users per organisation | Given | |
| 23 | 2027-01-01 | A right includes all sub-units; rules and the granting of rights stay with admins | Proposed | Follows the hierarchy; a rule can affect every unit |
| 24 | 2027-01-01 | Editors can correct published events; corrections are stored apart from the source data | Proposed | Editing per organisation needs something to edit, and a sync must not overwrite it |
| 25 | 2027-01-01 | Use machine learning | Given | |
| 26 | 2027-01-01 | It only suggests, for organisations, categories and duplicates; people confirm | Proposed | In a trial the model rated some different events higher than real duplicates |
| 27 | 2027-01-01 | The model runs in the cluster, not at an external service | Proposed | Events can contain personal data; a small model on the CPU is fast enough |
| 28 | 2027-01-01 | Use libraries as much as reasonable | Given | |
| 29 | 2027-01-01 | Hono for the REST API, CASL for permissions, fuzzball for text similarity, request-filtering-agent for blocking internal addresses | Proposed | Each replaces own code and worked in a short trial |
| 30 | 2027-01-01 | Titles that differ in words with digits are never merged automatically | Proposed | Text similarity alone rates "A1" and "B1" courses as equal |
| 31 | 2027-01-01 | Rules are edited graphically | Given | Built with React Query Builder; Blockly was compared as the alternative |
| 32 | 2027-01-01 | The rule document stays independent of the editor and can be imported and exported as YAML | Proposed | The editor can be replaced; rules can be backed up and shared |
| 33 | 2027-01-01 | Rules allow custom code for special cases, in conditions and assignments | Given | Written in CEL |
| 34 | 2027-01-01 | Issues are grouped under epics, which are issues of type Epic | Given | |
| 35 | 2027-01-01 | Epics replace the GitHub milestones | Proposed | Both would hold the same groups and the same progress |
| 36 | 2027-01-01 | `@marcbachmann/cel-js` for CEL, with its `matches` refused | Proposed | It checks fields and result types before saving and limits the size; `@bufbuild/cel` has safe regular expressions, but offers no such check and is still at 0.6 |
| 37 | 2027-01-01 | Packages export TypeScript source; only the apps are built | Proposed | No build order and no stale output between packages; Next.js, tsdown, Vitest and Node.js 26 all read TypeScript |
| 38 | 2027-01-01 | ESLint 10 with the Next.js and React Hooks plugins instead of `eslint-config-next` | Proposed | ESLint 9 is no longer supported, and `eslint-config-next` brings plugins that do not accept 10 |
| 39 | 2027-01-01 | Accept `@img/sharp-libvips` (LGPL-3.0-or-later), `caniuse-lite` (CC-BY-4.0), `spdx-exceptions` and `spdx-ranges` (CC-BY-3.0) | Proposed | libvips is a separate, unchanged shared library that Next.js uses for images; the others are data that only ask for attribution |
| 40 | 2027-01-01 | `main` requires one check, `all-checks`, that depends on all others | Proposed | New jobs need no change to the repository settings |
| 41 | 2027-01-01 | Hard-coded UI texts are found by `eslint-plugin-i18next`, missing and unused message keys by `@lingual/i18n-check` | Proposed | The type check alone finds neither texts outside the message file nor unused keys |
| 42 | 2027-01-01 | Darker accent, danger and muted colours than HeroUI's defaults | Proposed | White text on the default accent and danger has a contrast of about 3.5:1, muted text on the page 4.4:1; WCAG 2.2 AA asks for 4.5:1 |
| 43 | 2027-01-01 | Each administration area has its own folder and its own block of messages | Proposed | Areas can be built at the same time without conflicts |
| 44 | 2027-01-01 | Accept `jsonify` (public domain) | Proposed | Comes with `@lingual/i18n-check`, is used in tests only, and public domain sets no conditions |
| 45 | 2027-01-01 | `Temporal` for all date calculations in `packages/core` | Proposed | Part of Node.js 26; handles time zones, clock changes and calendar days without a library |
| 46 | 2027-01-01 | Time zone rules come from the runtime, not from the feed's `VTIMEZONE`; `windows-iana` translates Windows names | Proposed | Definitions in feeds are often shortened or outdated, and Outlook uses Windows names |
| 47 | 2027-01-01 | Source events are stored as delivered text plus the parsed fields as JSON, not in one column per field | Proposed | They are read only as a whole, and a new parsed field needs no migration |
| 48 | 2027-01-01 | Published events always have instants; all-day events also have dates, which are the truth | Proposed | One column sorts and filters all events without shifting all-day events |
| 49 | 2027-01-01 | Accept `postgres` and `tweetnacl` (Unlicense) | Proposed | The licence puts them in the public domain without conditions; only the Prisma CLI and the tests use them |
| 50 | 2027-01-01 | `rrule-temporal` for the dates of recurring events | Proposed | With a rule that never matches, such as 30 February, ical.js runs forever and would block the worker; `rrule-temporal` stops, and it calculates with `Temporal` and time zones |
| 51 | 2027-01-01 | A held run stores nothing, and a confirmation is only valid up to the number of removals the editor saw | Proposed | Storing only the new events would show them twice when a server renames all of them |
| 52 | 2027-01-01 | `containsWord` as an additional operator for whole words | Proposed | `contains` finds "intern" in "Internationales", and `\b` in RE2 syntax does not know umlauts |
| 53 | 2027-01-01 | Expressions may use only a list of functions, and repeat only over `categories` without nesting | Proposed | The CEL library limits the size of an expression but not its running time or memory |
| 54 | 2027-01-01 | A failed expression makes the whole condition unknown instead of false | Proposed | With false, `not` would turn a mistake into a match and could drop events |
| 55 | 2027-01-01 | The run history decides when a source is due; the job queue only carries out | Proposed | One place to look at, and no schedule per source that could differ from the settings |
| 56 | 2027-01-01 | The worker creates the tables of pg-boss itself, outside Prisma's migrations | Proposed | They belong to the library, which also updates them |
| 57 | 2027-01-01 | Login with Better Auth 1.7 and `@prisma/orm-better-auth` 8, without a peer override | Proposed | The trial worked: login, session and logout against a real OpenID Connect provider. The fallback, a client library with an own session table, is not needed |
| 58 | 2027-01-01 | Any OpenID Connect provider, chosen by settings; the first admins are named by address in `ADMIN_EMAILS` | Replaced by 71 | The provider is not decided yet, and somebody has to give the first rights |
| 59 | 2027-01-01 | Sessions last 12 hours and are not extended | Proposed | A forgotten login on a shared computer ends within a day |
| 60 | 2027-01-01 | Accounts are never linked by e-mail address | Replaced by 71 | An address can pass to another person, who would get the rights of the previous one |
| 61 | 2027-01-01 | The rules for rights are in `packages/core`, without database access | Proposed | The whole matrix of roles and objects can be tested as pure functions |
| 62 | 2027-01-01 | API tokens are own code instead of Better Auth's API key plugin | Proposed | It is a random value and a hash; the plugin brings its own table with some twenty columns for limits that are not needed |
| 63 | 2027-01-01 | No API token in the name of somebody else, not even by admins | Proposed | Whoever creates a token sees it, and could act as the other person |
| 64 | 2027-01-01 | After a change, the published events are derived from all stored events again, not only from the changed ones | Proposed | One event can change which others belong together, and the result then never depends on the order of changes; 50,000 events take seconds |
| 65 | 2027-01-01 | Published events without a source event are withdrawn, not deleted | Proposed | Their ID and corrections are needed again when a feed or a rule brings the event back |
| 66 | 2027-01-01 | Uncertain pairs have their own table, which every run rebuilds | Proposed | Each needs an ID and a reason for the review, and `Suggestion` belongs to the language model |
| 67 | 2027-01-01 | Differing numbers, levels and Roman numerals prevent every automatic merge, whatever the rule says | Proposed | A rule on time and place alone would otherwise merge parallel courses |
| 68 | 2027-01-01 | Events are compared only if the same people may see them | Proposed | Merging fills in missing fields, and a private text must not become public that way |
| 69 | 2027-01-01 | `packages/pipeline` for work on the database that the website and the worker share | Proposed | `packages/core` may not do I/O, and `packages/db` should not know the rules |
| 70 | 2027-01-01 | Activating a rule set builds the published events in the same transaction, not in a job afterwards | Proposed | Rules and events always fit together, and the admin sees the result or the error at once |
| 71 | 2027-01-01 | Local users with passwords; the user `admin` sets the password at the first login | Given | Replaces the login through an OpenID Connect provider, whose code is removed: two ways to log in would have to be kept safe |
| 72 | 2027-01-01 | The first password needs a setup code from the installation | Proposed | The website may be reachable before the installer opens it, and a stranger could otherwise become the admin |
| 73 | 2027-01-01 | Users get a link for their first password, which admins pass on | Proposed | Admins never know a password, and calmeleon needs no mail server |
| 74 | 2027-01-01 | Passwords need 12 characters, and nothing else | Proposed | Length protects better than required kinds of characters, which people meet with predictable patterns |
| 75 | 2027-01-01 | Users are locked, not deleted | Proposed | Their decisions and the audit log keep a name |
| 76 | 2027-01-01 | Limits for failed logins with `rate-limiter-flexible` in memory | Proposed | Better Auth's own limits work only for its HTTP addresses, which are closed; a shared counter is not worth a write per attempt with two replicas |
| 77 | 2027-01-01 | The website only sends jobs; fetching, also to test a link, happens in the worker | Proposed | Only one process needs access to foreign servers, with one set of protections |
| 78 | 2027-01-01 | Units that the active rules name cannot be renamed, moved or deleted in a way that breaks the rules | Proposed | The rules would otherwise fail at the next run, far from the cause |
| 79 | 2027-01-01 | Every object shows its own changes to its editors; the log of everything is for admins | Proposed | The log also contains units and people that an editor has no rights on |
| 80 | 2027-01-01 | Publish the image publicly at ghcr.io, for every commit on `main` | Given | Clusters can load it without a password, and the code is public anyway |
| 81 | 2027-01-01 | The image applies migrations with Prisma's control client instead of its CLI | Proposed | The CLI would add some 400 MB and hundreds of packages to the image |
| 82 | 2027-01-01 | A schema counts as ready if the database ever had it, not only if it is the current one | Proposed | Otherwise pods of the previous version could not start during an upgrade or after a rollback |
| 83 | 2027-01-01 | The chart generates all secrets and keeps them, together with the volume, when it is uninstalled | Proposed | Installing needs no preparation, and a volume without its password would be lost |
| 84 | 2027-01-01 | The rule editor checks in the browser with the code of the server | Proposed | Problems appear while typing without a request for every key, and both can never disagree about the rules |
| 85 | 2027-01-01 | The preview is on the page of a saved version, next to the button that activates it | Proposed | Nobody can activate rules without seeing what they change, also when going back to an older version |
| 86 | 2027-01-01 | The public gets events only through `publicEvents` in `packages/db`, and filters are evaluated there in SQL | Proposed | One place decides what is visible and what matches, for the API, the ICS links and the website |
| 87 | 2027-01-01 | The list of events has one entry per date, and a filter never covers more than the stored window | Proposed | Visitors ask what takes place when; a series without end has no last entry |
| 88 | 2027-01-01 | An unknown unit or parameter is an error, an unknown category is not | Proposed | Categories come from the feeds and can vanish for a while; a subscription must not break because of that |
| 89 | 2027-01-01 | A changed occurrence is public only if its series is, too | Proposed | Programs often mark only the series as private |
| 90 | 2027-01-01 | `timezones-ical-library` for the time zone definitions in ICS output | Proposed | Calendar programs need a `VTIMEZONE` for every zone, and ical.js brings none; it covers every zone the runtime knows |
| 91 | 2027-01-01 | An ICS link has the events of the stored window, not all that were ever published | Proposed | It then has the same events as the API with the same filter, and does not grow forever |
| 92 | 2027-01-01 | A changed occurrence keeps the `UID` of its series, even in a feed without the series | Proposed | Programs know this form from invitations to a single date, and an event has the same `UID` in every feed |
| 93 | 2027-01-01 | The public calendar keeps its whole view in the address, and the server chooses the events | Proposed | A view can be passed on and found again with the back button, and filters work the same as in the API |
| 94 | 2027-01-01 | FullCalendar shows only the grid of a month; our own links change the month | Proposed | The links work like all others, also without waiting for a script, and the month is part of the address |
| 95 | 2027-01-01 | Visitors cannot build excluding filters on the page, only open addresses that have them | Proposed | Few need it, and twice as many fields would make the filter harder for everybody |
| 96 | 2027-01-01 | An event keeps what its sources say in corrected fields, next to the corrected values | Proposed | Shows a changed source without running the rules again, also for dates that follow the correction of their series |
| 97 | 2027-01-01 | Corrections of a series also count for its changed occurrences where the sources agree | Proposed | A new title would otherwise miss on every date that was only moved |
| 98 | 2027-01-01 | The time of a series cannot be corrected | Proposed | Its rule, cancelled dates and changed occurrences all refer to the original start |
| 99 | 2027-01-01 | Editors can hide an event, but not publish one that its source keeps private | Proposed | Whoever runs the source decides what may become public |
| 100 | 2027-01-01 | The filter of a published calendar keeps deleted units and sources until an editor removes them | Proposed | Without them the filter could become empty and publish all events |
| 101 | 2027-01-01 | The write API names units and sources by ID, the public API by path | Proposed | Programs that change something must not hit another unit after a rename; addresses for people stay readable |
| 102 | 2027-01-01 | `onnxruntime-node` with `@huggingface/tokenizers` instead of `@huggingface/transformers` | Proposed | The same model with some 20 lines of own code; transformers.js would add about 180 MB for browsers and images to the worker |
| 103 | 2027-01-01 | The files of the model come from its authors, not from the conversion for transformers.js | Proposed | Only the original states its licence, and both were equally good in the trial |
| 104 | 2027-01-01 | The language model runs in a process of its own that ends after the work | Proposed | It needs no memory while idle, and neither a crash nor its computing time affects syncs |
| 105 | 2027-01-01 | The reports of ONNX Runtime to Microsoft are switched off in the code | Proposed | They are on by default, and nothing about the events or their use may leave the cluster |
| 106 | 2027-01-01 | Daily backups go to S3 | Given | Works with many providers and survives the loss of the cluster |
| 107 | 2027-01-01 | Restoring is a Job from a suspended CronJob, and refuses while the application runs | Proposed | It needs the same settings and keys as the backup, can be tested, and nothing is written meanwhile |
| 108 | 2027-01-01 | Every version on `main` that passed the checks can be installed at once | Given | The project owner wants to see the current state |
| 109 | 2027-01-01 | The cluster fetches updates itself; GitHub does not push them | Proposed | No access to the cluster is stored outside of it, and nothing has to be opened |
| 110 | 2027-01-01 | The worker reports metrics from the database at each request | Proposed | They are right after a restart, and with several workers |
| 111 | 2027-01-01 | Suggestions come from the most similar events (a weighted vote), not from a trained classifier | Proposed | Every decision counts at once, new units need no training, and each suggestion can name its reasons |
| 112 | 2027-01-01 | The quality of suggestions is measured only on decisions by people | Proposed | Measured on what rules assign, it would show how well the model copies the rules. Suggestions therefore start late |
| 113 | 2027-01-01 | An accepted suggestion is stored as a correction | Proposed | It survives syncs, can be undone and is logged without a second mechanism |
| 114 | 2027-01-01 | Pairs that only the language model finds similar go through the pipeline, which adds them to the review list after rules and decisions | Proposed | One place decides about duplicates, and the model cannot merge anything |
| 115 | 2027-01-01 | Duplicates found by the model are shown without a quality limit, and decisions store why a pair was listed | Proposed | The model finds pairs that no rule lists, so only decisions on them show what it adds |
| 116 | 2027-01-01 | Events are assigned to managed places in a tree: country, city, building, and below it floors, rooms and other parts | Given | |
| 117 | 2027-01-01 | Places have names instead of short names, and programs refer to them by ID | Proposed | There can be hundreds of rooms, and nobody should invent a short name for each |
| 118 | 2027-01-01 | Only admins change places | Proposed | They belong to all units, and a change affects the events of others |
| 119 | 2027-01-01 | Organisations have an address | Given | |
| 120 | 2027-01-01 | The address of an organisation is its own, not a reference to a managed place | Proposed | An office is rarely a venue, editors can change it without admins, and events cannot end up there by accident |
| 121 | 2027-01-01 | Every event gets a place as far as possible | Given | |
| 122 | 2027-01-01 | A place is assigned only if it is certain; the rest waits for an admin with a suggestion | Proposed | A wrong place sends people to the wrong building, and nobody would notice it in a long list |
| 123 | 2027-01-01 | One decision counts for all events with the same text | Proposed | Feeds repeat the same few texts |
| 124 | 2027-01-01 | Places are found by their names in the text, without the language model | Proposed | Names and house numbers need exact words; the result can be explained and is the same in every run |
| 125 | 2027-01-01 | The coordinates of places and a link to Google Maps are public, in the website, the REST API and the ICS links | Given | |
| 126 | 2027-01-01 | The place replaces the text of the source where people read it, which is added if it says more | Proposed | All events at a place look the same, and hints such as "back entrance" are not lost |
| 127 | 2027-01-01 | The link to the map is also in the description of ICS events | Proposed | Most calendar programs ignore the link that belongs to `LOCATION` |
| 128 | 2027-01-01 | The public calendar has a map from OpenFreeMap; an event without a place is shown at the address of its organisation | Given | |
| 129 | 2027-01-01 | The map uses `maplibre-gl` directly, without a React wrapper | Proposed | One component uses it, and `@vis.gl/react-maplibre` brings an alpha version of another library |
| 130 | 2027-01-01 | The map loads when a visitor opens its view, without asking first; the page says what is transferred | Proposed | Opening the map is a choice already, and no other page contacts OpenFreeMap |
| 131 | 2027-01-01 | Addresses are looked up with the Google Maps API | Given | |
| 132 | 2027-01-01 | An installation can store the coordinates of Google for good. This is a setting that is off by default, and the origin of coordinates is recorded | Given | The terms of Google limit storing them, so nobody should do it without knowing |
| 133 | 2027-01-01 | The worker asks Google, and only when an editor looks up an address. Since 147 also by itself | Proposed | The website has neither internet access nor the key. Queries cost money and tell Google something |
| 134 | 2027-01-01 | A source can belong to an organisation, but does not have to | Given | |
| 135 | 2027-01-01 | Only admins manage sources without an organisation | Proposed | Editing rights come through organisations, so nobody else could have one |
| 136 | 2027-01-01 | Rules for duplicates can compare the managed place, but a town never counts as the same place | Proposed | Different events start at the same time in the same town every day |
| 137 | 2027-01-02 | Rules can use further fields of a feed and any other ICS property by its name | Given | |
| 138 | 2027-01-02 | Details of co-organisers that could belong to several of them are left out | Proposed | ICS cannot group properties, and a wrong UID would assign events to the wrong organisation |
| 139 | 2027-01-02 | Further fields are internal, in particular e-mail addresses and phone numbers | Proposed | They are personal data, and their publication would need a decision of its own |
| 140 | 2027-01-02 | Places and organisers that feeds name by a UID are stored with address, phone and e-mail | Given | |
| 141 | 2027-01-02 | They are records of their own, linked to managed places and organisations | Proposed | A feed is untrusted: it must not change what people maintain, and organisations give editing rights |
| 142 | 2027-01-02 | A UID means the same place or organiser in all sources | Proposed | A UID is meant to be unique, and the same place in several feeds should be linked once |
| 143 | 2027-01-02 | Coordinates from a feed put an event on the map, but only exact ones and only without a managed place | Proposed | The centre of a town or the address of the organiser would claim a venue that nobody knows |
| 144 | 2027-01-02 | Short name and address from a feed help to recognise a place, but never against its text or a decision | Proposed | Feeds differ in how they fill these fields, and people must have the last word |
| 145 | 2027-01-02 | The logo is a c made of coloured days, the main colour is indigo | Given | Chosen from three drafts |
| 146 | 2027-01-02 | Places and organisers with a UID become managed places (country, town, place) and organisations by themselves, with address, coordinates, e-mail, phone and website | Given | |
| 147 | 2027-01-02 | For that, the worker looks up addresses and coordinates at Google if there is a key: each once, at most 200 a day | Proposed | Many feeds do not name the country. The limit leaves something of the daily quota for people |
| 148 | 2027-01-02 | New organisations are at the top of the tree; rules decide before the organiser, the organiser before the default unit | Proposed | Below another unit, its editors would get rights that nobody gave them |
| 149 | 2027-01-02 | What is uncertain stays open for an admin, and what a person changed, linked or deleted is not touched again | Proposed | A wrong place is worse than none, and nobody should have to correct the same thing twice |
| 150 | 2027-01-02 | Private events create no places and organisations, and contact data stays in the administration | Proposed | Lists of places and organisations are public, and contact data can be personal |
