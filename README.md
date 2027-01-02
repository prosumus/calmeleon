# calmeleon

calmeleon collects calendars from ICS links, cleans them up with configurable rules, and publishes the result as a website, ICS feeds and a REST API.

- **Synchronise** any number of ICS sources on a schedule.
- **Assign organisers**: rules map each event to an organisation and its sub-units.
- **Merge duplicates**: the same event from several sources is published once.
- **Publish** the result through any number of ICS links, each with its own filter.

> **Status: early development.** People can log in to the administration, where admins give rights on organisations. Editors add sources there and see what the worker downloads from them, and maintain the tree of organisations. The worker also applies the active rules and merges duplicates, and editors decide about uncertain ones. Editors also correct published events, and a later sync keeps their corrections. A language model in the worker [suggests organisations and categories](docs/machine-learning.md) once it has been right often enough on earlier decisions, and puts differently worded duplicates on the list for review. Admins edit the rules graphically and see a preview before they put them into use. Visitors see the published events as a list or by month, and can read them through [ICS links](#ics-links) and the [REST API](#rest-api). Editors publish calendars with a filter, each with its own link. Progress is tracked in the [issues](https://github.com/prosumus/calmeleon/issues), grouped by [epics](https://github.com/prosumus/calmeleon/issues?q=is%3Aissue%20type%3AEpic).

## Documentation

| If you want to | Read |
|---|---|
| understand what is being built, and in which order | [Concept](docs/concept.md) |
| see how the system is put together | [Architecture](docs/architecture.md) |
| install it on Kubernetes | [Installation](docs/installation.md) |
| write organiser and duplicate rules | [Rules](docs/rules.md) |
| know what machine learning does here | [Machine learning](docs/machine-learning.md) |
| use the logo or change colours | [Logo and colours](docs/brand.md) |
| know why something was decided | [Decisions](docs/decisions.md) |
| contribute | [CONTRIBUTING.md](CONTRIBUTING.md) and [Testing](docs/testing.md) |
| work on this repository with a coding agent | [AGENTS.md](AGENTS.md) |

## Development

You need Node.js 26 and [pnpm](https://pnpm.io/installation) 12. The dev container in `.devcontainer` brings Node.js.

```sh
pnpm install
pnpm dev      # website on http://localhost:3000, and the worker, which needs the database below
pnpm check    # everything CI checks
```

The integration tests start PostgreSQL 18 in Docker, and some need the [language model](docs/machine-learning.md#in-the-worker), which `pnpm model:fetch` downloads once (135 MB). For a database to develop with, run

```sh
docker run -d --name calmeleon-db -p 5432:5432 -e POSTGRES_PASSWORD=dev postgres:18-alpine
export DATABASE_URL=postgresql://postgres:dev@localhost:5432/postgres
pnpm db db migrate   # creates or updates the tables
```

Without settings, `pnpm dev` shows only the public website. For the administration, set these variables before `pnpm dev`, next to `DATABASE_URL`:

```sh
export APP_URL=http://localhost:3000
export AUTH_SECRET=only-for-development-only-for-development
export SETUP_CODE=setup-code-for-development
```

Then open <http://localhost:3000/admin>, enter the setup code and choose a password for the user `admin`.

The worker reads `DATABASE_URL` when it starts and adds the tables of its job queue. `pnpm db` runs the [Prisma CLI](https://www.prisma.io/docs/cli) for `packages/db`; how to change the data model is described in [AGENTS.md](AGENTS.md#changing-the-data-model).

The end-to-end tests need Docker, and a browser once: `pnpm playwright install chromium`.

`pnpm test:unit`, `pnpm test:integration` and `pnpm test:e2e` run one kind of test, `pnpm format` formats the code. After `pnpm build`, `pnpm --filter @calmeleon/web start` and `pnpm --filter @calmeleon/worker start` run the production build. `GET /api/health` answers `{"status":"ok"}` while the web process is alive.

## Setting up the login

calmeleon keeps its users and their passwords itself; no other service is needed.

1. Set these variables for the web process. The [Helm chart](docs/installation.md) does that by itself:

| Variable | Value |
|---|---|
| `DATABASE_URL` | PostgreSQL, `postgresql://…` |
| `APP_URL` | Address people use for the website, such as `https://calendar.example.org` |
| `AUTH_SECRET` | At least 32 random characters, for example from `openssl rand -base64 32`; the same for all web processes. A new value logs everybody out |
| `SETUP_CODE` | At least 16 random characters. Whoever knows it may set the first password |

2. Open `/admin` on the website. The first login asks for the setup code and a new password for the user `admin`, and is closed after that.
3. Create the other users under *Benutzer und Rechte*. For each you get a link that works once and for 7 days. Send it to the person, who chooses a password with it. Then give them an organisation or make them an admin; without that they can log in but change nothing.

Without `AUTH_SECRET` and `SETUP_CODE` there is no administration, only the public website.

**Forgotten password.** Another admin opens the user and resets the password, which gives a new link. If no admin can log in any more, delete the passwords of the admins in the database. The first login with the setup code is then open again:

```sql
DELETE FROM "Account" WHERE "userId" IN (SELECT "id" FROM "User" WHERE "role" = 'admin');
```

**Behind a proxy.** Failed logins are limited per address, which is the last one in the header `X-Forwarded-For`. The proxy must set or append this header, and pass on the host name in `Host` or `X-Forwarded-Host`.

## ICS links

Calendar programs can subscribe to the events. The button *Abonnieren* in the calendar shows the links:

- `/feeds/<name>.ics`, a published calendar with a fixed filter and a permanent link, and
- `/feeds/events.ics?unit=example-org/music&category=Concert`, a filter of your own with the parameters `unit`, `category`, `location` and `q` of the REST API. The button makes this link from the filter that is set. Nothing has to be created for it.

An event that is in several of them always has the same identifier. Editors create published calendars in the administration under "Kalender".

## REST API

Everybody can read the published events as JSON, without a login:

```sh
curl 'http://localhost:3000/api/v1/events?unit=example-org/music&from=2027-01-01&limit=10'
```

| Address | Answer |
|---|---|
| `/api/v1/events` | Events by date. Filter with `from`, `to`, `calendar`, `unit`, `category`, `location` and `q`; a hyphen excludes, as in `-category=Internal` |
| `/api/v1/events/{id}` | One event with its sources and dates |
| `/api/v1/units`, `/api/v1/calendars` | Organisations with their units, published calendars |
| `/api/v1/openapi.json` | Description of all of this for programs (OpenAPI 3.1) |

Editors can also manage sources, units and published calendars this way. They create an API token in the administration under "API-Schlüssel". It has the rights of its owner.

```sh
curl http://localhost:3000/api/v1/sources -H 'Authorization: Bearer calmeleon_…'
curl -X PATCH http://localhost:3000/api/v1/sources/<id> -H 'Authorization: Bearer calmeleon_…' \
  -H 'Content-Type: application/json' -d '{"enabled": false}'
```

## Stack

TypeScript, Node.js, Next.js, Prisma ORM 8, PostgreSQL, Tailwind CSS and HeroUI, deployed on Kubernetes. Versions are in [Architecture](docs/architecture.md#stack).

Code and documentation are in English. The user interface is in German and prepared for more languages.

## License

[MIT](LICENSE). The licence covers the code. Republishing events from other people's calendars needs their permission.
