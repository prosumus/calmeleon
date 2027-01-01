# calmeleon

calmeleon collects calendars from ICS links, cleans them up with configurable rules, and publishes the result as a website, ICS feeds and a REST API.

- **Synchronise** any number of ICS sources on a schedule.
- **Assign organisers**: rules map each event to an organisation and its sub-units.
- **Merge duplicates**: the same event from several sources is published once.
- **Publish** the result through any number of ICS links, each with its own filter.

> **Status: concept.** There is no runnable application yet. Progress is tracked in the [issues](https://github.com/prosumus/calmeleon/issues), grouped by [epics](https://github.com/prosumus/calmeleon/issues?q=is%3Aissue%20type%3AEpic).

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

## Stack

TypeScript, Node.js, Next.js, Prisma ORM 8, PostgreSQL, Tailwind CSS and HeroUI, deployed on Kubernetes. Versions are in [Architecture](docs/architecture.md#stack).

Code and documentation are in English. The user interface is in German and prepared for more languages.

## License

[MIT](LICENSE). The licence covers the code. Republishing events from other people's calendars needs their permission.
