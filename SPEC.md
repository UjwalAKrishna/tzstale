# tzstale 1.0 specification

## Problem

Governments changed clock rules in 2025 and 2026. Every runtime carries its own copy of the IANA time zone
database (tzdb), so one machine can hold several copies of different age, and the old ones are silently an hour
off. tzstale asks each runtime for its UTC offset at instants where old and new rules differ and reports the ones
that answer with the old rules.

## First version

1. Runtimes: Node.js (ICU), Python (`zoneinfo`, with system data or the `tzdata` package), Java (`tzdb.dat`),
   the system zoneinfo directory, and PostgreSQL when `psql` can reach a server.
2. Discovery: every `node`, `python`, `python3`, `python3.N` and `java` on `PATH`, `JAVA_HOME`, `TZDIR` or the usual
   zoneinfo directories, and `psql` with its normal connection settings. `--target` replaces discovery.
3. A bundled expectation table. Each row is a zone, a UTC instant and the expected offset, with the tzdb release that
   made the change, its date and a quote from the release notes (`NEWS`). A change that cannot be found in `NEWS` is
   not listed.
4. The verdict comes from offsets, never from a version string. The version a runtime reports is shown, and used only
   to avoid calling data stale when it is newer than the table.
5. Text report and `--json`.

## Command line

    tzstale [--target <kind[=value]>]... [--zone <name>]... [--json] [--list] [--no-color]

| Flag | Purpose |
| :-- | :-- |
| `--target <kind[=value]>` | Check only this. Kinds: `node`, `python`, `java` (executable), `zoneinfo` (directory), `postgres` (connection string). Without a value: whatever discovery finds for that kind. Repeatable |
| `--zone <name>` | Check only this zone from the table. Repeatable |
| `--list` | Print the expectation table with sources and exit |
| `--json` | JSON on stdout |
| `--no-color`, `--help`, `--version` | As usual |

Exit codes:

- 0: at least one runtime was checked and none is stale
- 1: at least one runtime is stale
- 2: usage error, nothing could be checked, or a runtime named with `--target` could not be checked

## Runtime states

| State | Meaning |
| :-- | :-- |
| `ok` | Every offset matches the table |
| `stale` | At least one offset differs, or a listed zone is missing |
| `newer` | Offsets differ, but the runtime reports a tzdb release after the last one in the table. Not judged |
| `skipped` | Not checked, with the reason |

## Dependencies

No runtime dependencies. TZif files and Java's `tzdb.dat` are read by small parsers in the source. Reading
`tzdb.dat` works on a JRE, which cannot compile a probe. Development: TypeScript, Biome, `@types/node`.

## Test plan

- Unit: TZif and POSIX rule parsing, `tzdb.dat` parsing, comparison, report, arguments.
- Integration: the real Node.js and Python, with Python pointed at old and current zoneinfo files; the built command
  and its exit codes.
- Table: `scripts/verify-table.ts` checks every quote against IANA `NEWS` and every offset against real tzdata
  releases. The release before the change must fail and the release itself must pass.
- CI only: PostgreSQL in a container, and the Java reader compared with a real JDK for every zone.

## Left out

pytz, dateutil, chrono-tz, Go, Ruby, PHP, .NET, browsers, the Windows time zone registry, scanning containers, scanning
for data files bundled in applications, updating anything, rule changes before 2025.
