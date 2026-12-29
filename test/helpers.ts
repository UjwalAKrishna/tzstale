import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { TABLE } from "../src/table.ts";

export const fromRepo = (path: string) =>
  fileURLToPath(new URL(`../${path}`, import.meta.url));

export const OLD_DATA = fromRepo("test/fixtures/zoneinfo-2025c");
export const CURRENT_DATA = fromRepo("test/fixtures/zoneinfo-2026f");

export const PROBES = TABLE.changes.flatMap(({ probes }) => probes);

export const at = (text: string) => Date.parse(text) / 1000;

/**
 * Real runtimes are used when the machine has them. CI lists the ones it installs in
 * TZSTALE_REQUIRE, so that a missing runtime fails there instead of being skipped.
 */
export function skipUnless(name: string, available: boolean): string | false {
  if (available) return false;
  if (process.env.TZSTALE_REQUIRE?.split(",").includes(name)) {
    throw new Error(`${name} is required here but was not found`);
  }
  return `${name} is not available`;
}

export function firstWorking(
  commands: string[],
  args: string[],
): string | null {
  return (
    commands.find((command) => spawnSync(command, args).status === 0) ?? null
  );
}

export const PYTHON = firstWorking(
  ["python3", "python"],
  ["-c", "import zoneinfo"],
);
