# calmeleon

calmeleon collects calendars from ICS links, cleans them up with configurable rules, and publishes the result as a website, ICS feeds and a REST API.

- **Synchronise** any number of ICS sources on a schedule.
- **Assign organisers**: rules map each event to an organisation and its sub-units.
- **Merge duplicates**: the same event from several sources is published once.
- **Publish** the result through any number of ICS links, each with its own filter.

> **Status: early development.** People can log in to the administration, where admins give rights on organisations. The worker downloads the sources on schedule and stores their events, but there is no page yet to add sources or see events. Published events can be read through the [REST API](#rest-api). The worker also applies the active rules and merges duplicates, but the editor for rules and the list of uncertain duplicates are still missing. Progress is tracked in the [issues](https://github.com/prosumus/calmeleon/issues), grouped by [epics](https://github.com/prosumus/calmeleon/issues?q=is%3Aissue%20type%3AEpic).

## Documentation

| If you want to | Read |
|---|---|
| understand what is being built, and in which order | [Concept](docs/concept.md) |
| see how the system is put together | [Architecture](docs/architecture.md) |
| write organiser and duplicate rules | [Rules](docs/rules.md) |
| know what machine learning does here | [Machine learning](docs/machine-learning.md) |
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

The integration tests start PostgreSQL 18 in Docker. For a database to develop with, run

```sh
docker run -d --name calmeleon-db -p 5432:5432 -e POSTGRES_PASSWORD=dev postgres:18-alpine
export DATABASE_URL=postgresql://postgres:dev@localhost:5432/postgres
pnpm db db migrate   # creates or updates the tables
```

Without settings, `pnpm dev` shows only the public website. For the administration, run an identity provider for development in a second terminal. It prints the variables to set before `pnpm dev`, next to `DATABASE_URL`:

```sh
pnpm dev:login       # accepts every name; "admin" becomes an admin
```

The worker reads `DATABASE_URL` when it starts and adds the tables of its job queue. `pnpm db` runs the [Prisma CLI](https://www.prisma.io/docs/cli) for `packages/db`; how to change the data model is described in [AGENTS.md](AGENTS.md#changing-the-data-model).

The end-to-end tests need Docker, and a browser once: `pnpm playwright install chromium`.

`pnpm test:unit`, `pnpm test:integration` and `pnpm test:e2e` run one kind of test, `pnpm format` formats the code. After `pnpm build`, `pnpm --filter @calmeleon/web start` and `pnpm --filter @calmeleon/worker start` run the production build. `GET /api/health` answers `{"status":"ok"}` while the web process is alive.

## Setting up the login

calmeleon keeps no passwords. People log in through an existing provider that supports OpenID Connect, such as Keycloak, Microsoft Entra ID or Authentik.

1. Register calmeleon at the provider as a confidential web application with the redirect address `<APP_URL>/api/auth/callback/oidc`.
2. Set these variables for the web process:

| Variable | Value |
|---|---|
| `DATABASE_URL` | PostgreSQL, `postgresql://…` |
| `APP_URL` | Address people use for the website, such as `https://calendar.example.org` |
| `AUTH_SECRET` | At least 32 random characters, for example from `openssl rand -base64 32`; the same for all web processes |
| `OIDC_ISSUER` | The provider's issuer, without `/.well-known/openid-configuration` |
| `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | From the registration |
| `ADMIN_EMAILS` | Addresses, separated by commas, whose owners become admins when they log in |
| `OIDC_TRUST_EMAIL` | `true` if the provider does not say that addresses are verified, as Entra ID does not. Only for a provider where people cannot choose their address themselves |
| `OIDC_SCOPES` | Optional, `openid email profile` if not set |

3. Log in with one of the addresses in `ADMIN_EMAILS`. Everybody else can log in too, but may change nothing until an admin gives them an organisation under *Benutzer und Rechte*. People appear there after their first login.

Without any `OIDC_…` variable there is no administration, only the public website. Removing an address from `ADMIN_EMAILS` does not take the role away; another admin does that in the administration. After a change of provider, people with a known address are refused, because their old account is not theirs for certain; delete the rows of the table `User` to start anew.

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

## Stack

TypeScript, Node.js, Next.js, Prisma ORM 8, PostgreSQL, Tailwind CSS and HeroUI, deployed on Kubernetes. Versions are in [Architecture](docs/architecture.md#stack).

Code and documentation are in English. The user interface is in German and prepared for more languages.

## License

[MIT](LICENSE). The licence covers the code. Republishing events from other people's calendars needs their permission.
