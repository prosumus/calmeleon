# calmeleon

calmeleon collects calendars from ICS links, cleans them up with configurable rules, and publishes the result as a website, ICS feeds and a REST API.

- **Synchronise** any number of ICS sources on a schedule.
- **Assign organisers**: rules map each event to an organisation and its sub-units.
- **Merge duplicates**: the same event from several sources is published once.
- **Publish** the result through any number of ICS links, each with its own filter.

> **Status: early development.** The website shows its German layout and navigation without features. The worker downloads the sources on schedule and stores their events, but there is no page yet to add sources or see events. Rules can be checked and run, but are not connected. Progress is tracked in the [issues](https://github.com/prosumus/calmeleon/issues), grouped by [epics](https://github.com/prosumus/calmeleon/issues?q=is%3Aissue%20type%3AEpic).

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

The worker reads `DATABASE_URL` when it starts and adds the tables of its job queue. The website does not use the database yet. `pnpm db` runs the [Prisma CLI](https://www.prisma.io/docs/cli) for `packages/db`; how to change the data model is described in [AGENTS.md](AGENTS.md#changing-the-data-model).

The end-to-end tests need a browser once: `pnpm playwright install chromium`.

`pnpm test:unit`, `pnpm test:integration` and `pnpm test:e2e` run one kind of test, `pnpm format` formats the code. After `pnpm build`, `pnpm --filter @calmeleon/web start` and `pnpm --filter @calmeleon/worker start` run the production build. `GET /api/health` answers `{"status":"ok"}` while the web process is alive.

## Stack

TypeScript, Node.js, Next.js, Prisma ORM 8, PostgreSQL, Tailwind CSS and HeroUI, deployed on Kubernetes. Versions are in [Architecture](docs/architecture.md#stack).

Code and documentation are in English. The user interface is in German and prepared for more languages.

## License

[MIT](LICENSE). The licence covers the code. Republishing events from other people's calendars needs their permission.
