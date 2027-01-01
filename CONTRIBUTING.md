# Contributing

## Issues

All work is tracked in [GitHub issues](https://github.com/prosumus/calmeleon/issues). The issue's own state says where it stands:

| State | Meaning |
|---|---|
| Open, nobody assigned | Ready to be picked up once the issues it depends on are closed |
| Open, assigned | In progress; a draft pull request is linked |
| Closed as completed | Merged, tested and documented |
| Closed as not planned | Dropped; a comment gives the reason |
| Closed as duplicate | Continues in the linked issue |

Milestones group issues into the steps described in the [concept](docs/concept.md#milestones).

## Workflow

1. Pick an open issue whose dependencies are closed, or open one. Assign it to yourself.
2. Create a branch and open a draft pull request early, with `Closes #<number>` in the description.
3. Write unit and integration tests together with the code ([testing](docs/testing.md)).
4. Update the documentation in the same pull request.
5. Mark the pull request as ready when all checks pass. Merging closes the issue.

If you find more work on the way, open a new issue instead of widening the current one.

## Done means

- The acceptance criteria in the issue are met.
- Unit and integration tests cover the change, and all checks pass.
- User documentation (`README.md`, `docs/`) and agent documentation (`AGENTS.md`) match the new state.
- New decisions are recorded in [docs/decisions.md](docs/decisions.md).
- UI texts are in the message file, in German.

## Conventions

- Code, comments, commits, issues and documentation in English.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/), for example `feat(core): merge events by title similarity`.
- Contributions are published under the [MIT licence](LICENSE).
