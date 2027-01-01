# Contributing

## Issues

All work is tracked in [GitHub issues](https://github.com/prosumus/calmeleon/issues). Each issue has one of GitHub's own [statuses](https://docs.github.com/en/issues/tracking-your-work-with-issues/learning-about-issues/about-issue-statuses), which must always show where the work stands:

| Status | Meaning | Set by |
|---|---|---|
| Backlog | Waits for other issues, or is not planned yet | GitHub, for new issues |
| Todo | Can be started: everything it depends on is closed | You |
| In progress | Someone is working on it | You, when you start; GitHub, when a draft pull request is linked |
| In review | The linked pull request is ready | GitHub, when the pull request is ready |
| Done | Merged, tested and documented | GitHub, when the pull request is merged |
| Not planned, Duplicate | Dropped, with a comment that gives the reason; or continued in another issue | You |

Choose the status below the title of the issue, or set it on the command line:

```bash
gh api -X PATCH repos/prosumus/calmeleon/issues/<number> -f status="In progress"
```

Assigning a person alone does not mean "In progress"; GitHub then sets Todo at most. An epic is In progress from the first sub-issue that is started. Statuses are a public preview at GitHub, so check the result after setting one.

Issues are grouped under **epics**: issues of the GitHub type *Epic*, one for each step in the [concept](docs/concept.md#epics). Every other issue is a sub-issue of exactly one epic. An epic has no code of its own and is closed as completed when all its sub-issues are closed and its result can be demonstrated. Do not use milestones or labels for grouping.

## Workflow

1. Pick an open issue whose dependencies are closed, or open one as a sub-issue of the epic it belongs to. Assign it to yourself and set it, and its epic, to In progress.
2. Create a branch and open a draft pull request early, with `Closes #<number>` in the description.
3. Write unit and integration tests together with the code ([testing](docs/testing.md)).
4. Update the documentation in the same pull request.
5. Mark the pull request as ready when all checks pass. The issue then moves to In review. Merging closes it as Done. Set issues that can now be started to Todo, and close the epic if this was its last sub-issue.

If you find more work on the way, open a new issue instead of widening the current one.

## Done means

- The acceptance criteria in the issue are met.
- Unit and integration tests cover the change, and all checks pass.
- User documentation (`README.md`, `docs/`) and agent documentation (`AGENTS.md`) match the new state.
- New decisions are recorded in [docs/decisions.md](docs/decisions.md).
- UI texts are in the message file, in German.

## Libraries

Use a library instead of writing your own code wherever that is reasonable. Look for one before you start, beginning with the [list already chosen](docs/architecture.md#libraries-instead-of-own-code).

A library fits if it

- is maintained: a release within about a year, or finished and widely used
- has a licence that allows use in an MIT project: MIT, ISC, BSD, Apache-2.0 or MPL-2.0 without changes to its files. GPL and AGPL do not fit; ask about any other. `pnpm licenses:check` enforces this; accepted exceptions are listed in `scripts/licenses.ts`.
- works with the versions in use, above all Prisma 8, React 19 and Node.js 26
- solves a good part of the problem. A few clear lines of own code are better than a dependency.

Do not wrap or rebuild what a library already does. If you write something yourself although a library exists, give the reason in the pull request. New libraries for a whole task go into the list and, if the choice was not obvious, into the [decisions](docs/decisions.md).

## Conventions

- Code, comments, commits, issues and documentation in English.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/), for example `feat(core): merge events by title similarity`.
- Contributions are published under the [MIT licence](LICENSE).
