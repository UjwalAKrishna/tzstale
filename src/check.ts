import { type Candidate, discover } from "./discover.ts";
import { formatOffset } from "./offset.ts";
import {
  type Kind,
  probeJava,
  probeNode,
  probePostgres,
  probePython,
  probeZoneinfo,
  type Reading,
} from "./probes.ts";
import type { Probe, RuleChange, Table } from "./table.ts";

export interface Finding {
  zone: string;
  at: string;
  expected: string;
  /** null when the runtime does not know the zone. */
  actual: string | null;
  release: string;
  released: string;
  summary: string;
}

export interface RuntimeResult {
  kind: Kind;
  /** Executable, directory or connection string; empty for the default PostgreSQL connection. */
  location: string;
  status: "ok" | "stale" | "newer" | "skipped";
  version: string | null;
  /** tzdb release the runtime reports, when it reports one. */
  tzdb: string | null;
  data: string | null;
  /** Why the runtime was skipped. */
  reason: string | null;
  /** Answers that differ from the table. */
  findings: Finding[];
}

export interface Summary {
  checked: number;
  ok: number;
  stale: number;
  newer: number;
  skipped: number;
}

const PROBES: Record<
  Kind,
  (value: string, probes: readonly Probe[]) => Promise<Reading>
> = {
  node: probeNode,
  python: probePython,
  java: probeJava,
  zoneinfo: probeZoneinfo,
  postgres: probePostgres,
};

/** True when tzdb release `a` came after `b`. Letters run a to z, then za, zb and so on. */
export function isLater(a: string, b: string): boolean {
  const pattern = /^\d{4}[a-z]+$/;
  return pattern.test(a) && pattern.test(b) && a > b;
}

export function parseOffset(text: string): number {
  const match = /^([+-])(\d{2}):(\d{2})$/.exec(text);
  if (match === null) throw new Error(`Bad offset: ${text}`);
  const seconds = Number(match[2]) * 3600 + Number(match[3]) * 60;
  return match[1] === "-" ? -seconds : seconds;
}

export function judge(
  reading: Reading,
  changes: readonly RuleChange[],
  through: string,
  format: (seconds: number) => string,
): Pick<RuntimeResult, "status" | "findings"> {
  const findings: Finding[] = [];
  let index = 0;
  for (const { probes, release, released, summary } of changes) {
    for (const { zone, at, offset } of probes) {
      const actual = reading.offsets[index] ?? null;
      index += 1;
      if (actual === parseOffset(offset)) continue;
      findings.push({
        zone,
        at,
        expected: offset,
        actual: actual === null ? null : format(actual),
        release,
        released,
        summary,
      });
    }
  }
  if (findings.length === 0) return { status: "ok", findings };
  const newer = reading.tzdb !== null && isLater(reading.tzdb, through);
  return { status: newer ? "newer" : "stale", findings };
}

export function selectZones(table: Table, zones: readonly string[]): Table {
  if (zones.length === 0) return table;
  const known = new Set(
    table.changes.flatMap(({ probes }) => probes.map(({ zone }) => zone)),
  );
  for (const zone of zones) {
    if (!known.has(zone)) {
      throw new Error(
        `No rule change is listed for "${zone}". Listed zones: ${[...known].join(", ")}`,
      );
    }
  }
  const changes = table.changes
    .map((change) => ({
      ...change,
      probes: change.probes.filter(({ zone }) => zones.includes(zone)),
    }))
    .filter(({ probes }) => probes.length > 0);
  return { ...table, changes };
}

export interface Target {
  kind: Kind;
  /** null asks for whatever discovery finds for the kind. */
  value: string | null;
}

async function measure(
  { kind, value }: Candidate,
  table: Table,
): Promise<{ result: RuntimeResult; identity: string | null }> {
  const base = { kind, location: value };
  const probes = table.changes.flatMap((change) => change.probes);
  let reading: Reading;
  try {
    reading = await PROBES[kind](value, probes);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return {
      result: {
        ...base,
        status: "skipped",
        version: null,
        tzdb: null,
        data: null,
        reason,
        findings: [],
      },
      identity: null,
    };
  }
  return {
    result: {
      ...base,
      ...judge(reading, table.changes, table.through, formatOffset),
      version: reading.runtimeVersion,
      tzdb: reading.tzdb,
      data: reading.data,
      reason: null,
    },
    identity: `${kind}:${reading.identity}`,
  };
}

export interface CheckResult {
  runtimes: RuntimeResult[];
  summary: Summary;
  /** False when nothing could be judged, or a runtime the user named could not be. */
  complete: boolean;
}

export async function check(
  table: Table,
  targets: readonly Target[],
  env: NodeJS.ProcessEnv = process.env,
  windows = process.platform === "win32",
): Promise<CheckResult> {
  const needsDiscovery =
    targets.length === 0 || targets.some(({ value }) => value === null);
  const found = needsDiscovery ? await discover(env, windows) : [];
  const candidates: Candidate[] = targets.length === 0 ? found : [];
  const notFound: Kind[] = [];
  for (const { kind, value } of targets) {
    if (value !== null) {
      candidates.push({ kind, value });
      continue;
    }
    const matches = found.filter((candidate) => candidate.kind === kind);
    candidates.push(...matches);
    if (matches.length === 0) notFound.push(kind);
  }

  const measured = await Promise.all(
    candidates.map((candidate) => measure(candidate, table)),
  );
  const seen = new Set<string>();
  const runtimes: RuntimeResult[] = [];
  for (const { result, identity } of measured) {
    if (identity !== null) {
      if (seen.has(identity)) continue;
      seen.add(identity);
    }
    runtimes.push(result);
  }
  const count = (status: RuntimeResult["status"]) =>
    runtimes.filter((runtime) => runtime.status === status).length;
  const summary: Summary = {
    checked: count("ok") + count("stale"),
    ok: count("ok"),
    stale: count("stale"),
    newer: count("newer"),
    skipped: count("skipped"),
  };

  // Discovery may find a broken python3 stub, and that is fine. A named target must be judged.
  const judged = ({ kind }: { kind: Kind }, results: RuntimeResult[]) =>
    results.some(
      (result) =>
        result.kind === kind &&
        (result.status === "ok" || result.status === "stale"),
    );
  const complete =
    summary.checked > 0 &&
    notFound.length === 0 &&
    targets.every((target) =>
      target.value === null
        ? judged(target, runtimes)
        : judged(
            target,
            measured
              .map(({ result }) => result)
              .filter(({ location }) => location === target.value),
          ),
    );
  for (const kind of notFound) {
    summary.skipped += 1;
    runtimes.push({
      kind,
      location: "",
      status: "skipped",
      version: null,
      tzdb: null,
      data: null,
      reason: "none found on this machine",
      findings: [],
    });
  }
  return { runtimes, summary, complete };
}
