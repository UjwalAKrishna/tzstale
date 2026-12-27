# Contributing to tzstale

Thanks for considering a contribution. This document covers local setup, the branch and commit conventions, and how to open a pull request.

## Setup

Requirements: Node.js 22 or newer and npm.

```sh
git clone https://github.com/UjwalAKrishna/tzstale.git
cd tzstale
npm ci
```

Before opening a pull request, run the same checks CI runs:

```sh
npm run lint
npm run typecheck
npm run build
npm test
```

All four must pass. Tests that need a runtime you do not have are skipped; CI runs them all.

## Branches

Branch from `develop` and use one of these prefixes, followed by a short kebab-case description:

- `feat/` for new behaviour
- `fix/` for bug fixes
- `core/` for foundational repository and tooling work
- `docs/` for documentation changes
- `chore/` for maintenance that does not change behaviour
- `refactor/` for internal restructuring without behaviour changes

Example: `fix/venv-discovery`.

## Commits

Commits follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <short imperative summary>
```

- Keep each commit to one logical change.
- Use a lower-case subject with no trailing full stop.
- Add a body only when the reason for the change is not obvious from the subject.

Examples:

```
feat(table): add the 2027a changes
fix(probes): read java.home from a shim
docs(readme): document the --json flag
```

## Pull requests

- Open pull requests against `develop`, not `main`.
- Keep pull requests focused. Split unrelated changes into separate pull requests.
- Describe what changed and how you tested it. The pull request template lists the expected sections.
- Make sure CI passes on Linux, macOS and Windows before requesting review.

## Adding a rule change

Rows in `src/table.ts` come from the IANA release notes and nowhere else.

1. Read the release's section in [`NEWS`](https://data.iana.org/time-zones/tzdb/NEWS). If the change is not described there, do not add it.
2. Add the row with the release, its date, a sentence quoted from `NEWS`, and an instant at which the old and the new rules give different offsets.
3. Update `through` and `checked`, add the matching PyPI `tzdata` version to the `table` job in `ci.yml`, and refresh the current files in `test/fixtures`.
4. Run the check yourself:

```sh
curl -fsS -o NEWS https://data.iana.org/time-zones/tzdb/NEWS
python -m pip install --no-deps --target tzdata/2026.6 tzdata==2026.6   # one folder per release, from 2024.2 on
node scripts/verify-table.ts NEWS tzdata
```

## Scope

tzstale asks runtimes and reports. It does not update anything and does not search applications for bundled data. Features outside [SPEC.md](SPEC.md) are unlikely to be accepted; open an issue before writing code.

## Conduct

Participation in this project is governed by the [Code of Conduct](CODE_OF_CONDUCT.md).
