import type { CheckResult, RuntimeResult } from "./check.ts";
import type { Kind } from "./probes.ts";
import type { Table } from "./table.ts";

const FIX: Record<Kind, string> = {
  node: "install a Node.js release with newer ICU data, or point NODE_ICU_DATA at newer data",
  python:
    "update the data named above: the operating system's tzdata, or the tzdata package with pip",
  java: "update the JDK or JRE",
  zoneinfo: "update the operating system's tzdata package",
  postgres:
    "update PostgreSQL, or the server's tzdata package if it was built to use system data",
};

const NAMES: Record<Kind, string> = {
  node: "Node.js",
  python: "Python",
  java: "Java",
  zoneinfo: "zoneinfo",
  postgres: "PostgreSQL",
};

type Paint = (
  style: "red" | "green" | "yellow" | "dim",
  text: string,
) => string;

function painter(color: boolean): Paint {
  const codes = { red: 31, green: 32, yellow: 33, dim: 2 };
  return (style, text) =>
    color ? `\u001b[${codes[style]}m${text}\u001b[0m` : text;
}

/** Runtimes supply some of this text, so control characters are not passed on to the terminal. */
function printable(text: string): string {
  return text.replace(/\p{Cc}/gu, "?");
}

const shortTime = (at: string) => `${at.slice(0, 10)} ${at.slice(11, 16)}Z`;

function table(rows: string[][], indent: string): string[] {
  const widths = (rows[0] ?? []).map((_, column) =>
    Math.max(...rows.map((row) => row[column]?.length ?? 0)),
  );
  return rows.map(
    (row) =>
      indent +
      row
        .map((cell, column) =>
          column === row.length - 1 ? cell : cell.padEnd(widths[column] ?? 0),
        )
        .join("  "),
  );
}

const STATUS = {
  ok: ["green", "ok"],
  stale: ["red", "STALE"],
  newer: ["yellow", "newer"],
  skipped: ["yellow", "skipped"],
} as const;

const INDENT = "  ";

function renderRuntime(runtime: RuntimeResult, paint: Paint): string[] {
  const [style, label] = STATUS[runtime.status];
  const name = [NAMES[runtime.kind], runtime.version].filter(Boolean).join(" ");
  const tzdb = runtime.tzdb === null ? "" : `, tzdb ${runtime.tzdb}`;
  const location =
    runtime.location ||
    (runtime.kind === "postgres" ? "default connection" : "");
  const lines = [
    `${paint(style, label.padEnd(7))}  ${printable(name + tzdb)}${location ? paint("dim", `  ${printable(location)}`) : ""}`,
  ];
  if (runtime.reason !== null) lines.push(INDENT + printable(runtime.reason));
  if (runtime.findings.length === 0) return lines;

  if (runtime.data !== null) {
    lines.push(paint("dim", `${INDENT}data: ${printable(runtime.data)}`));
  }
  lines.push(
    ...table(
      runtime.findings.map((finding) => [
        finding.zone,
        shortTime(finding.at),
        finding.actual === null
          ? `zone missing, not ${finding.expected}`
          : `says ${finding.actual}, not ${finding.expected}`,
        finding.release,
        finding.summary,
      ]),
      INDENT,
    ),
  );
  if (runtime.status === "stale") {
    lines.push(`${INDENT}To fix: ${FIX[runtime.kind]}`);
  } else {
    lines.push(
      `${INDENT}Not judged: this data is newer than the table in this version of tzstale`,
    );
  }
  return lines;
}

const plural = (count: number, noun: string) =>
  `${count} ${noun}${count === 1 ? "" : "s"}`;

export function renderText(
  { runtimes, summary }: CheckResult,
  { through, checked }: Table,
  color: boolean,
): string {
  const paint = painter(color);
  const lines = runtimes.flatMap((runtime) => renderRuntime(runtime, paint));
  if (runtimes.length === 0) lines.push("No runtimes found.");
  const counts = [`${plural(summary.checked, "runtime")} checked`];
  counts.push(`${summary.stale} stale`);
  if (summary.newer > 0) counts.push(`${summary.newer} not judged`);
  if (summary.skipped > 0) counts.push(`${summary.skipped} skipped`);
  lines.push(
    "",
    `${counts.join(", ")}. Rule changes through tzdb ${through}, read ${checked}.`,
  );
  return `${lines.join("\n")}\n`;
}

export function renderJson(
  { runtimes, summary }: CheckResult,
  { through, checked, source }: Table,
): string {
  return `${JSON.stringify({ table: { through, checked, source }, summary, runtimes }, null, 2)}\n`;
}

export function renderList(expectations: Table): string {
  const { through, checked, source, changes } = expectations;
  const rows = changes.flatMap(({ release, released, summary, probes }) =>
    probes.map(({ zone, at, offset }) => [
      release,
      released,
      zone,
      shortTime(at),
      offset,
      summary,
    ]),
  );
  return `${[
    ...table(
      [["tzdb", "released", "zone", "instant", "offset", "change"], ...rows],
      "",
    ),
    "",
    `Through tzdb ${through}, read ${checked} from ${source}`,
  ].join("\n")}\n`;
}
