# Development concept

calmeleon takes events from many ICS feeds, assigns each one to an organisation and sub-unit, merges duplicates, and publishes the result. Rules that can be changed in the UI drive every one of these steps. No existing open source tool was found that covers all of them, which is why this is a new development.

Related: [architecture](architecture.md) · [rules](rules.md) · [machine learning](machine-learning.md) · [testing](testing.md) · [decisions](decisions.md)

## Scope of version 1

| Area | Included | Not included |
|---|---|---|
| Sources | ICS over HTTP(S), including `webcal://` links | CalDAV, Exchange, scraping websites |
| Organisers | A tree of organisations and sub-units with addresses, assigned by rules | Importing the tree from a directory service |
| Places | A tree of countries, cities, buildings, floors and rooms with addresses | Maps, routes, opening hours |
| Duplicates | Automatic merging, a review list for uncertain cases, manual merge and split | Merging on the word of a model alone |
| Machine learning | [Suggestions](machine-learning.md) for organisations, categories and duplicates, confirmed by people | Decisions without a person, external AI services, text generation |
| Rules | Graphical rule editor; versioned rule sets with validation, preview and rollback; [CEL expressions](rules.md#custom-code-for-special-cases) for special cases; YAML import and export | Programs in rules beyond single expressions |
| Editing | Correcting published events; rights per organisation | Creating events that come from no source |
| Publishing | Public website, REST API, and any number of ICS links, each with its own filter | Writing back to the sources, e-mail newsletters |
| Languages | German UI, texts kept in message files | A second language, translating event content |

## Assumptions

These were not specified. Changing one affects the parts named beside it.

| Assumption | Affects |
|---|---|
| Up to about 200 sources and 50,000 current events | One worker and PostgreSQL as the only data store |
| Admins maintain rules in the UI, not in files in the repository | Rule sets live in the database; YAML import and export is available |
| Published calendars are public; only administration needs a login | No visitor accounts |
| Places are the same for all units; only admins change them | One tree of places; editors choose among them |
| Rights on a unit include its sub-units; rules stay with admins | The permission check and the rule editor |
| One installation serves one organisation tree | No multi-tenancy |
| Admins create the users; nobody can register | No e-mail is sent; admins pass on the links for passwords themselves |
| One PostgreSQL instance without failover is enough | The chart's own database has a single replica and daily backups |
| Events default to the `Europe/Berlin` time zone when a feed names none | Configurable per source |

## Roles and rights

Editing rights are given to users **per organisation**. A right on an organisation or sub-unit also covers everything below it. One user can have rights on several units.

| Who | Can do |
|---|---|
| Visitor | Browse and filter events, subscribe to a published calendar or to their own filter; no login |
| Editor of a unit | Edit what belongs to that unit and its sub-units, see the table below |
| Admin | Everything in all units, plus rules, users, rights and API tokens of others |

| Object | Belongs to | An editor needs rights on |
|---|---|---|
| Event | The unit assigned to it | That unit; to move the event, also the new unit |
| Source | The unit responsible for it, or none | That unit; its default unit must be covered too. Without a unit, admins only |
| Published calendar | The unit responsible for it | That unit; the filter may include events of any unit |
| Organisation unit | Its parent | The unit itself to rename it or change its address, the parent to add, move or delete it |
| Possible duplicate | The units of both events | Both units; otherwise an admin decides. This also holds for undoing a decision |
| Rule set | The whole installation | Admins only, because one rule can affect every unit |
| Place | The whole installation | Admins only, because all units share the places |

- Running a source gives no rights on its events if the rules assign them to another unit.
- Unassigned events can be edited by admins only.
- When an event changes its unit, the rights follow at once.
- Only admins give and withdraw rights.

## Epics

Each epic ends with something that can be used or demonstrated. Epics are [GitHub issues of type Epic](https://github.com/prosumus/calmeleon/issues?q=is%3Aissue%20type%3AEpic), the work packages are their sub-issues, and the state of the issues is the only record of progress.

| Epic | Result |
|---|---|
| M1 Foundation | Empty application and worker build, test and run in CI against a real PostgreSQL |
| M2 Import | Sources are fetched on schedule; their events are stored unchanged and survive faulty feeds |
| M3 Rules and duplicates | Events are assigned to organisations and merged; a rule change can be previewed first |
| M4 Publishing | Visitors see the calendar, subscribe to ICS feeds, and the REST API is documented |
| M5 Administration | Editors maintain events, sources, calendars and duplicates of their organisations after logging in; admins maintain rules and rights |
| M6 Operation | Installed on Kubernetes with its own database through a Helm chart, monitored, with a tested restore |
| M7 Learning suggestions | The system suggests organisations, categories and possible duplicates, and shows how often it is right |
| M8 Places | Events are assigned to managed places and can be filtered and published by place |
| M9 Appearance | calmeleon has its own logo and colours, in the public calendar and the administration |

M7 comes last because it learns from the decisions people make in M5. M3 should start with real feeds. Which fields the sources actually fill decides which rules are useful, and the similarity thresholds can only be set against real data.

## Risks

| Risk | Response |
|---|---|
| **Prisma ORM 8 is new.** 8.0.1 came out on 22 December 2026 and its API differs from Prisma 7. | All database access stays in `packages/db`. Prisma 7 [is maintained until 22 June 2028](https://www.prisma.io/docs/versioning-and-support) and is the fallback. |
| **Wrong merges hide real events.** | Automatic merging only above a strict threshold, review for the rest, every merge can be undone. |
| **A broken feed wipes events.** | Only a complete, valid download may remove events; a sudden large drop is held for confirmation. |
| **Feed URLs are entered by users**, so the server could be made to call internal addresses. | Internal and private addresses are blocked at connection time. |
| **Suggestions are wrong or trusted blindly.** | They need a person's confirmation and appear only once they are right often enough on past decisions. |
| **Personal data in feeds** (attendees, e-mail addresses). | Attendees are discarded on import; organiser addresses are never published by default. |
| **Rights to event texts and images.** | Permission is recorded per source before it is published. |

## Open questions

1. How many feeds are there, and can a few real links be used as test data?
