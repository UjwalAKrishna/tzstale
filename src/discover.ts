import { readdir, realpath, stat } from "node:fs/promises";
import { delimiter, join } from "node:path";
import type { Kind } from "./probes.ts";

export interface Candidate {
  kind: Kind;
  /** Executable, directory or connection string. */
  value: string;
}

const EXECUTABLES: [Kind, RegExp][] = [
  ["node", /^node$/],
  ["python", /^python(3(\.\d+)?)?$/],
  ["java", /^java$/],
  ["postgres", /^psql$/],
];

const ZONEINFO_DIRECTORIES = [
  "/usr/share/zoneinfo",
  "/usr/lib/zoneinfo",
  "/usr/share/lib/zoneinfo",
  "/etc/zoneinfo",
];

async function resolvePath(
  path: string,
  wanted: "file" | "directory",
): Promise<string | null> {
  try {
    const info = await stat(path);
    const matches = wanted === "file" ? info.isFile() : info.isDirectory();
    return matches ? await realpath(path) : null;
  } catch {
    return null;
  }
}

async function namesIn(directory: string): Promise<string[]> {
  try {
    return await readdir(directory);
  } catch {
    // PATH often names directories that do not exist or cannot be read.
    return [];
  }
}

/** Finds runtimes through PATH, JAVA_HOME and TZDIR. Nothing is executed here. */
export async function discover(
  env: NodeJS.ProcessEnv,
  windows: boolean,
): Promise<Candidate[]> {
  const found: Candidate[] = [];
  const seen = new Set<string>();
  const add = async (kind: Kind, path: string) => {
    const real = await resolvePath(
      path,
      kind === "zoneinfo" ? "directory" : "file",
    );
    if (real === null) return;
    // A virtual environment links to its base Python but has its own packages, so links are kept
    // apart here and compared by the installation that Python reports.
    const key = `${kind}:${kind === "python" ? path : real}`;
    if (seen.has(key)) return;
    seen.add(key);
    found.push({ kind, value: path });
  };

  const suffix = windows ? ".exe" : "";
  // On Windows a copy of the environment is case-sensitive, and the name is usually "Path".
  const path = env.PATH ?? env.Path ?? "";
  for (const directory of new Set(path.split(delimiter).filter(Boolean))) {
    for (const file of (await namesIn(directory)).sort()) {
      if (!file.endsWith(suffix)) continue;
      const name = file.slice(0, file.length - suffix.length);
      const kind = EXECUTABLES.find(([, pattern]) => pattern.test(name))?.[0];
      if (kind === "postgres") {
        if (!seen.has("postgres")) found.push({ kind, value: "" });
        seen.add("postgres");
      } else if (kind !== undefined) {
        await add(kind, join(directory, file));
      }
    }
  }
  if (env.JAVA_HOME) {
    await add("java", join(env.JAVA_HOME, "bin", `java${suffix}`));
  }
  for (const directory of env.TZDIR ? [env.TZDIR] : ZONEINFO_DIRECTORIES) {
    await add("zoneinfo", directory);
  }
  const order: Kind[] = ["node", "python", "java", "zoneinfo", "postgres"];
  return found.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}
