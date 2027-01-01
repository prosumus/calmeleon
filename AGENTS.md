# Instructions for coding agents

calmeleon synchronises ICS calendars, applies rules for organisers and duplicates, and publishes the result.

**Status: concept only.** There is no application code and there are no build or test commands yet. Add the commands here in the pull request that introduces them.

## Read first

| Before you | Read |
|---|---|
| start any work | the GitHub issue and [docs/concept.md](docs/concept.md) |
| change code structure, database, API or deployment | [docs/architecture.md](docs/architecture.md) |
| touch rules or duplicate matching | [docs/rules.md](docs/rules.md) |
| touch suggestions or the language model | [docs/machine-learning.md](docs/machine-learning.md) |
| write tests | [docs/testing.md](docs/testing.md) |
| question a choice | [docs/decisions.md](docs/decisions.md) |

## Always

- **Work from an issue.** Use GitHub's own issue states as described in [CONTRIBUTING.md](CONTRIBUTING.md). Assign the issue when you start and link the pull request with `Closes #<number>`. New issues become sub-issues of an epic (issue type *Epic*). Create no status labels, no milestones and no task lists in files.
- **Test everything** with unit and integration tests in the same pull request. Never skip or weaken a test.
- **Document everything** in the same pull request, for both audiences: people (`README.md`, `docs/`) and agents (this file). Delete statements that are no longer true.
- **Use libraries** instead of own code wherever reasonable. Check the [chosen libraries](docs/architecture.md#libraries-instead-of-own-code) and the [criteria](CONTRIBUTING.md#libraries) first, and look up the current version and licence in the registry rather than from memory.
- **English** for code, comments, commits, issues and docs. **German** for UI texts, and only in `apps/web/messages/de.json`.
- Record new decisions in `docs/decisions.md`. Entries marked *Given* come from the project owner: ask before departing from them.

## Boundaries

- `packages/core` is pure: no Prisma, Next.js, network, file system or current time.
- Only `packages/db` imports Prisma.
- Stored source events are never modified after import. Published events are always derived from them plus the editors' corrections, which are stored separately.
- Editing rights depend on the organisation unit. Every write goes through the shared permission function in the service layer; see [Roles and rights](docs/concept.md#roles-and-rights).
- Machine learning only suggests. It never merges, assigns or publishes, and no event data goes to an external service.
- Event content and feed URLs are untrusted input. Fetch feeds only through the guarded fetcher.
- No personal data, private feed URLs, or host names and values of a real installation in fixtures, logs, issues or commits. This repository is public.

## Where your training data is probably wrong

- **Prisma 8 is not Prisma 7.** There is no `@prisma/client`, `prisma generate` or `prisma migrate`. Edit `contract.prisma`, then run `prisma contract emit`, `prisma migration plan --name <name>` and `prisma db migrate`. Commit `contract.json`, `contract.d.ts` and `migrations/`. Queries look like `db.orm.public.Event.where({ … }).all()`. Use `@onCreate(uuid())`, not `@default(uuid())`. Look things up at <https://www.prisma.io/docs/llms.txt>, and ignore pages under `/v6/` or `/v7/`.
- After a failed `contract emit`, `migration plan` still uses the previous contract. Check that emit succeeded before planning.
- **HeroUI 3 is not HeroUI 2.** There is no `HeroUIProvider`, and styles come from `@import "@heroui/styles"` after Tailwind.
- **Tailwind CSS 4** is configured in CSS, not in `tailwind.config.js`.
- **TypeScript stays at 6.0** until `typescript-eslint` and `eslint-config-next` accept 7.
