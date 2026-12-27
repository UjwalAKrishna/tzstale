#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { check, selectZones, type Target } from "./check.ts";
import { KINDS } from "./probes.ts";
import { renderJson, renderList, renderText } from "./report.ts";
import { TABLE } from "./table.ts";

const HELP = `Usage: tzstale [flags]

Asks the runtimes on this machine for UTC offsets that changed in 2025 and 2026
and reports the ones that still answer with the old rules.

Without --target it checks node, python and java on PATH, JAVA_HOME, the system
zoneinfo directory, and PostgreSQL when psql can connect.

Flags:
  --target <kind[=value]>  Check only this; repeatable
                             node, python, java   an executable
                             zoneinfo             a directory
                             postgres             a connection string
                           Without a value: what is found for that kind
  --zone <name>            Check only this zone from the table; repeatable
  --list                   Print the table of expected offsets with sources
  --json                   Print JSON
  --no-color               Disable colour (also: NO_COLOR); FORCE_COLOR=1 forces it on
  -h, --help               Show this help
  -v, --version            Show the version

Exit codes: 0 nothing stale, 1 stale data found, 2 usage error, or a runtime
named with --target (or every runtime) could not be checked
`;

function parseTarget(text: string): Target {
  const split = text.indexOf("=");
  const name = split === -1 ? text : text.slice(0, split);
  const value = split === -1 ? null : text.slice(split + 1);
  const kind = KINDS.find((known) => known === name);
  if (kind === undefined) {
    throw new Error(
      `--target expects one of ${KINDS.join(", ")}, got "${name}"`,
    );
  }
  if (value === "") throw new Error(`--target ${name}= needs a value`);
  if (
    kind === "postgres" &&
    value !== null &&
    (/^\w+:\/\/[^/@]*:.*@/.test(value) || /password\s*=/i.test(value))
  ) {
    // The connection string is shown in the report and is visible in the process list.
    throw new Error(
      "Leave the password out of the connection string; use PGPASSWORD or a password file",
    );
  }
  return { kind, value };
}

async function readVersion(): Promise<string> {
  const manifest: unknown = JSON.parse(
    await readFile(new URL("../package.json", import.meta.url), "utf8"),
  );
  if (
    typeof manifest !== "object" ||
    manifest === null ||
    !("version" in manifest) ||
    typeof manifest.version !== "string"
  ) {
    throw new Error("Could not read the version from package.json");
  }
  return manifest.version;
}

async function run(args: string[]): Promise<number> {
  const { values: options } = parseArgs({
    args,
    options: {
      target: { type: "string", multiple: true, default: [] },
      zone: { type: "string", multiple: true, default: [] },
      list: { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      "no-color": { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
      version: { type: "boolean", short: "v", default: false },
    },
  });
  if (options.help) {
    process.stdout.write(HELP);
    return 0;
  }
  if (options.version) {
    process.stdout.write(`${await readVersion()}\n`);
    return 0;
  }

  const table = selectZones(TABLE, options.zone);
  const targets = options.target.map(parseTarget);
  if (options.list) {
    process.stdout.write(
      options.json ? `${JSON.stringify(table, null, 2)}\n` : renderList(table),
    );
    return 0;
  }

  const result = await check(table, targets);
  if (options.json) {
    process.stdout.write(renderJson(result, table));
  } else {
    const { NO_COLOR, FORCE_COLOR } = process.env;
    const supportsColor = FORCE_COLOR
      ? FORCE_COLOR !== "0"
      : process.stdout.isTTY === true;
    const color = supportsColor && !NO_COLOR && !options["no-color"];
    process.stdout.write(renderText(result, table, color));
  }
  if (result.summary.stale > 0) return 1;
  return result.complete ? 0 : 2;
}

// Setting exitCode instead of calling process.exit lets piped output finish.
try {
  process.exitCode = await run(process.argv.slice(2));
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(
    `tzstale: ${message}\nRun "tzstale --help" for usage.\n`,
  );
  process.exitCode = 2;
}
