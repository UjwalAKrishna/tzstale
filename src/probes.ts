import { execFile } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import type { Probe } from "./table.ts";
import { parseTzdbDat } from "./tzdbdat.ts";
import { tzifOffsetAt } from "./tzif.ts";

export const KINDS = [
  "node",
  "python",
  "java",
  "zoneinfo",
  "postgres",
] as const;
export type Kind = (typeof KINDS)[number];

/** What a runtime answered. Offsets are in seconds, in probe order; null means an unknown zone. */
export interface Reading {
  runtimeVersion: string | null;
  tzdb: string | null;
  /** Where the runtime takes its data from, when that is not obvious. */
  data: string | null;
  /** Two readings with the same identity are the same installation. */
  identity: string;
  offsets: (number | null)[];
}

const TIMEOUT_MS = 15_000;

interface Output {
  stdout: string;
  stderr: string;
}

function run(
  file: string,
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
): Promise<Output> {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      { env, timeout: TIMEOUT_MS, windowsHide: true, encoding: "utf8" },
      (error, stdout, stderr) => {
        if (error === null) return resolve({ stdout, stderr });
        if (error.killed) {
          return reject(
            new Error(`no answer within ${TIMEOUT_MS / 1000} seconds`),
          );
        }
        const lines = stderr.split(/\r?\n/).filter((line) => line.trim());
        reject(
          new Error(
            lines.at(-1)?.trim() ??
              (typeof error.code === "string"
                ? `cannot run it (${error.code})`
                : `exited with code ${error.code}`),
          ),
        );
      },
    );
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Checks the JSON a probe script printed. */
export function parseReading(stdout: string, expected: number): Reading {
  let value: unknown;
  try {
    value = JSON.parse(stdout);
  } catch {
    throw new Error("the probe did not print JSON");
  }
  const text = (field: unknown) => (typeof field === "string" ? field : null);
  if (
    !isRecord(value) ||
    !Array.isArray(value.offsets) ||
    value.offsets.length !== expected ||
    !value.offsets.every((o) => o === null || Number.isInteger(o))
  ) {
    throw new Error("the probe printed an unexpected answer");
  }
  return {
    runtimeVersion: text(value.runtimeVersion),
    tzdb: text(value.tzdb),
    data: text(value.data),
    identity: text(value.identity) ?? "",
    offsets: value.offsets as (number | null)[],
  };
}

/** Script arguments: a JSON array of [zone, instant] pairs. */
function questions(probes: readonly Probe[]): string {
  return JSON.stringify(probes.map(({ zone, at }) => [zone, at]));
}

// Written for old Node versions: no optional chaining and no recent Intl options.
const NODE_SCRIPT = `
const offsets = JSON.parse(process.argv[1]).map(([zone, at]) => {
  let format;
  try {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone: zone, hour12: false, year: "numeric", month: "numeric",
      day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
    });
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
  const instant = new Date(at);
  const part = {};
  for (const { type, value } of format.formatToParts(instant)) part[type] = Number(value);
  const local = Date.UTC(part.year, part.month - 1, part.day, part.hour % 24, part.minute, part.second);
  return Math.round((local - instant.getTime()) / 1000);
});
console.log(JSON.stringify({
  runtimeVersion: process.versions.node,
  tzdb: process.versions.tz || null,
  data: "ICU " + process.versions.icu,
  identity: process.execPath,
  offsets,
}));
`;

export async function probeNode(
  file: string,
  probes: readonly Probe[],
): Promise<Reading> {
  const { stdout } = await run(file, ["-e", NODE_SCRIPT, questions(probes)]);
  return parseReading(stdout, probes.length);
}

// "python -c" puts the working directory first on sys.path. It is removed before any import, so
// that a file named json.py in the current directory is not executed.
const PYTHON_SCRIPT = `
import sys
if sys.path and sys.path[0] == "":
    del sys.path[0]
import json, os, re
from datetime import datetime, timezone
version = "%d.%d.%d" % sys.version_info[:3]
try:
    import zoneinfo
except ImportError:
    sys.exit("Python " + version + " has no zoneinfo module (added in 3.9)")
def release(folder):
    try:
        with open(os.path.join(folder, "tzdata.zi"), encoding="utf-8") as f:
            found = re.search(r"\\d{4}[a-z]+", f.readline())
            return found.group(0) if found else None
    except OSError:
        return None
tzdb = data = None
asked = json.loads(sys.argv[1])
for folder in zoneinfo.TZPATH:
    if any(os.path.isfile(os.path.join(folder, *zone.split("/"))) for zone in ["Etc/UTC", "UTC"] + [a[0] for a in asked]):
        data, tzdb = folder, release(folder)
        break
else:
    try:
        import tzdata
        data = "tzdata package " + tzdata.__version__
        tzdb = tzdata.IANA_VERSION
    except ImportError:
        sys.exit("Python " + version + " has no time zone data (no system files, no tzdata package)")
offsets = []
for zone, at in asked:
    instant = datetime.strptime(at, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    try:
        local = instant.astimezone(zoneinfo.ZoneInfo(zone))
    except zoneinfo.ZoneInfoNotFoundError:
        offsets.append(None)
    else:
        offsets.append(int(local.utcoffset().total_seconds()))
print(json.dumps({
    "runtimeVersion": version, "tzdb": tzdb, "data": data,
    "identity": version + " " + sys.prefix, "offsets": offsets,
}))
`;

export async function probePython(
  file: string,
  probes: readonly Probe[],
): Promise<Reading> {
  const { stdout } = await run(file, ["-c", PYTHON_SCRIPT, questions(probes)]);
  return parseReading(stdout, probes.length);
}

export function epoch(at: string): number {
  return Date.parse(at) / 1000;
}

function hasCode(error: unknown, ...codes: string[]): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    codes.includes(String(error.code))
  );
}

async function readIfPresent(path: string): Promise<Buffer | null> {
  try {
    return await readFile(path);
  } catch (error) {
    if (hasCode(error, "ENOENT", "ENOTDIR")) return null;
    throw error;
  }
}

/** `java` may be a shim, so Java itself is asked where it is installed. */
export async function probeJava(
  file: string,
  probes: readonly Probe[],
): Promise<Reading> {
  const { stderr } = await run(file, ["-XshowSettings:properties", "-version"]);
  const property = (name: string) =>
    new RegExp(`^\\s*${name.replaceAll(".", "\\.")} = (.+?)\\s*$`, "m").exec(
      stderr,
    )?.[1] ?? null;
  const home = property("java.home");
  if (home === null) throw new Error("it did not report java.home");
  const path = join(home, "lib", "tzdb.dat");
  const data = await readIfPresent(path);
  if (data === null) throw new Error(`no time zone file at ${path}`);
  const zones = parseTzdbDat(data);
  return {
    runtimeVersion: property("java.version"),
    tzdb: zones.version,
    data: path,
    identity: home,
    offsets: probes.map(({ zone, at }) => zones.offsetAt(zone, epoch(at))),
  };
}

async function zoneinfoRelease(directory: string): Promise<string | null> {
  for (const name of ["+VERSION", "tzdata.zi"]) {
    const data = await readIfPresent(join(directory, name));
    const found = /\d{4}[a-z]+/.exec(
      data?.toString("latin1", 0, 200).split("\n")[0] ?? "",
    );
    if (found !== null) return found[0];
  }
  return null;
}

export async function probeZoneinfo(
  directory: string,
  probes: readonly Probe[],
): Promise<Reading> {
  let found = false;
  try {
    found = (await stat(directory)).isDirectory();
  } catch (error) {
    if (!hasCode(error, "ENOENT", "ENOTDIR")) throw error;
  }
  if (!found) throw new Error("not a directory");
  const offsets: (number | null)[] = [];
  for (const { zone, at } of probes) {
    const data = await readIfPresent(join(directory, zone));
    offsets.push(data === null ? null : tzifOffsetAt(data, epoch(at)));
  }
  // Unknown zones mean old data, but only if the directory holds time zone files at all.
  if (
    offsets.every((offset) => offset === null) &&
    (await readIfPresent(join(directory, "Etc", "UTC"))) === null &&
    (await readIfPresent(join(directory, "UTC"))) === null
  ) {
    throw new Error("no time zone files in this directory");
  }
  return {
    runtimeVersion: null,
    tzdb: await zoneinfoRelease(directory),
    data: null,
    identity: directory,
    offsets,
  };
}

/** Zone names and instants come from the bundled table, which holds no quotes. */
export function postgresQuery(probes: readonly Probe[]): string {
  const rows = probes.map(
    ({ zone, at }, index) => `(${index}, '${zone}', '${at}'::timestamptz)`,
  );
  return `
WITH asked(i, zone, instant) AS (VALUES ${rows.join(", ")}),
known AS MATERIALIZED (SELECT name FROM pg_timezone_names),
answers AS (
  SELECT i, CASE WHEN zone IN (SELECT name FROM known) THEN
    extract(epoch FROM (instant AT TIME ZONE zone) - (instant AT TIME ZONE 'UTC'))::int
  END AS seconds FROM asked
)
SELECT json_build_object(
  'runtimeVersion', split_part(current_setting('server_version'), ' ', 1),
  'offsets', (SELECT json_agg(seconds ORDER BY i) FROM answers)
)`;
}

/** An empty connection string leaves everything to psql: PG* variables, service file, defaults. */
export async function probePostgres(
  connection: string,
  probes: readonly Probe[],
): Promise<Reading> {
  const target = connection === "" ? [] : ["--dbname", connection];
  const { stdout } = await run(
    "psql",
    [
      "--no-psqlrc",
      "--no-password",
      "--quiet",
      "--tuples-only",
      "--no-align",
      "--set=ON_ERROR_STOP=1",
      ...target,
      "--command",
      postgresQuery(probes),
    ],
    { PGCONNECT_TIMEOUT: "5", ...process.env },
  );
  return { ...parseReading(stdout, probes.length), identity: connection };
}
