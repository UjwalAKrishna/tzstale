<img src="assets/logo.svg" alt="" width="220">

# tzstale

Finds the runtimes on a machine that still use old time zone rules: Node.js, Python, Java, the system zoneinfo files and PostgreSQL.

[![CI](https://img.shields.io/github/actions/workflow/status/UjwalAKrishna/tzstale/ci.yml?branch=main&label=CI)](https://github.com/UjwalAKrishna/tzstale/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/tzstale)](https://www.npmjs.com/package/tzstale)
[![licence: MIT](https://img.shields.io/badge/licence-MIT-green)](LICENSE)

```sh
npx tzstale
```

[![tzstale finding old rules in Node.js and in a zoneinfo directory](assets/demo.gif)](assets/demo.mp4)

British Columbia, Alberta, Manitoba, Morocco and Cuba all changed their clock rules in 2026. Every runtime carries its own copy of the time zone database, so a server can be right in Java, right in `date`, and one hour off in Node.js. tzstale asks each runtime for its UTC offset at instants where the old and new rules differ, and compares the answers with a table taken from the IANA release notes.

## Quick start

Needs Node.js 22 or later. The runtimes it checks can be older.

```console
$ npx tzstale
STALE    Node.js 26.13.1, tzdb 2026e  C:\Program Files\nodejs\node.exe
  data: ICU 78.3
  America/Havana  2026-12-01 12:00Z  says -05:00, not -04:00  2026f  Cuba: no fall back in 2026
  To fix: install a Node.js release with newer ICU data, or point NODE_ICU_DATA at newer data
ok       Java 21.0.13.1, tzdb 2026f  C:\Program Files\Eclipse Adoptium\jre-21.0.13.10002-hotspot\bin\java.exe

2 runtimes checked, 1 stale. Rule changes through tzdb 2026f, read 2026-12-28.
```

Read a row as: at this instant the runtime says -05:00, and the right answer is -04:00 since tzdb 2026f.

You may see that same Cuba row. On 2026-12-28 the newest releases of Node.js 22, 24 and 26 still carried tzdb 2026e. If you have no users in Cuba, check only the zones you need:

```sh
npx tzstale --zone America/Vancouver --zone America/Edmonton
```

## What is checked

| Runtime | How it is found | How it is asked |
| :-- | :-- | :-- |
| Node.js | `node` on `PATH` | Runs a short script that uses `Intl` |
| Python 3.9 or later | `python`, `python3`, `python3.N` on `PATH` | Runs a short script that uses `zoneinfo`, and reports whether the data is the system's or the `tzdata` package's |
| Java | `java` on `PATH`, `JAVA_HOME` | Asks Java for its home directory and reads `lib/tzdb.dat`, the file `java.time` loads. A JRE is enough |
| System zoneinfo | `TZDIR`, or `/usr/share/zoneinfo` and similar | Reads the compiled files |
| PostgreSQL | `psql` on `PATH`, with its usual `PG*` variables | Runs one `SELECT`. Skipped when no server answers |

Use `--target` to check something else instead. It can be repeated:

```sh
npx tzstale --target python=.venv/bin/python
npx tzstale --target java=/opt/jdk-17/bin/java --target node
npx tzstale --target "postgres=host=db.internal user=app dbname=app"
```

Passwords are refused in a connection string; use `PGPASSWORD` or a password file.

To check a container image that has no Node.js in it, copy its files out:

```sh
docker cp my-container:/usr/share/zoneinfo ./zoneinfo
npx tzstale --target zoneinfo=./zoneinfo
```

## Flags

| Flag | Purpose |
| :-- | :-- |
| `--target <kind[=value]>` | Check only this. Kinds: `node`, `python`, `java`, `zoneinfo`, `postgres`. Without a value, whatever is found for that kind. Repeatable |
| `--zone <name>` | Check only this zone from the table. Repeatable |
| `--list` | Print the table of expected offsets. With `--json` it includes the quotes from the release notes |
| `--json` | Print JSON |
| `--no-color` | Disable colour. `NO_COLOR` and `FORCE_COLOR=1` work too |

| Exit code | Meaning |
| :-- | :-- |
| 0 | At least one runtime was checked and none is stale |
| 1 | At least one runtime is stale |
| 2 | Usage error, nothing could be checked, or a runtime named with `--target` could not be checked |

In CI, name what you depend on, so that a missing runtime fails instead of being skipped:

```yaml
- run: npx tzstale --target python --target java --zone America/Vancouver
```

## JSON

```sh
npx tzstale --json | jq '.runtimes[] | select(.status == "stale") | .location'
```

`table` names the source and the last release read. `summary` holds the counts. Each entry in `runtimes` has `kind`, `location`, `status` (`ok`, `stale`, `newer` or `skipped`), `version`, `tzdb`, `data`, `reason` and `findings`. A finding has `zone`, `at`, `expected`, `actual` (`null` when the zone is missing), `release`, `released` and `summary`.

## The table

| tzdb release | Released | Change |
| :-- | :-- | :-- |
| 2025a | 2025-01-15 | Paraguay stays on -03 all year |
| 2025b | 2025-03-22 | Chile's Aysén Region gets the zone `America/Coyhaique`, on -03 all year |
| 2026a | 2026-03-01 | Moldova switches at EU times, one hour later than the old data says |
| 2026b | 2026-04-22 | British Columbia stays on -07 all year |
| 2026c | 2026-07-08 | Alberta stays on -06 all year |
| 2026c | 2026-07-08 | Morocco and Western Sahara move to +00 all year on 2026-09-20 |
| 2026d | 2026-09-11 | Canada's Northwest Territories (`America/Inuvik`) stay on -06 all year |
| 2026e | 2026-09-29 | Manitoba stays on -05 all year |
| 2026f | 2026-10-27 | Cuba does not fall back on 2026-11-01; -04 through 2027-11-07 |

Every row comes from the IANA release notes, [`NEWS`](https://data.iana.org/time-zones/tzdb/NEWS), read on 2026-12-28. Release 2025c changed only past timestamps and has no row. `scripts/verify-table.ts` runs in CI: it looks up each quote in `NEWS`, and checks each offset against the tzdata releases from 2024b to 2026f. The release before a change must give another answer, and the release itself must give the expected one.

## Limits

- The table ends at tzdb 2026f. A later rule change is not detected until a new version of tzstale lists it. If a runtime reports newer data than the table and disagrees with it, the state is `newer` and it is not judged.
- Changes to past timestamps are not checked, nor are rule changes before 2025.
- Only the runtimes above are checked. Many libraries bundle their own data: pytz, dateutil, chrono-tz (used by Polars), Go programs with `time/tzdata`. The Windows time zone registry, .NET, PHP and Ruby are not checked either.
- It asks a newly started runtime. A process that has been running since before an update may still hold the old rules, so restart services after updating.
- It reports and changes nothing.
- Version managers often keep runtimes outside `PATH`. Name those with `--target`.

Tested in CI with real Node.js 22, 24 and 26, Python, Java 21 and PostgreSQL 16 and 18, on Linux, and without PostgreSQL on macOS and Windows. The Java file reader is compared with `java.time` for every zone.

## Licence

[MIT](LICENSE). The time zone files under `test/fixtures` are from the IANA time zone database, which is in the public domain.
