import assert from "node:assert/strict";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { discover } from "../src/discover.ts";

const windows = process.platform === "win32";
let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "tzstale-"));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function program(...path: string[]): string {
  const file = join(root, ...path);
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(windows ? `${file}.exe` : file, "");
  if (!windows) chmodSync(file, 0o755);
  return windows ? `${file}.exe` : file;
}

test("finds runtimes on PATH, JAVA_HOME and TZDIR, in a fixed order", async () => {
  const python = program("b", "python3.12");
  const node = program("a", "node");
  program("a", "nodemon");
  program("a", "python3-config");
  program("a", "psql");
  program("b", "psql");
  const java = program("jdk", "bin", "java");
  mkdirSync(join(root, "tz"));
  const found = await discover(
    {
      PATH: [join(root, "a"), join(root, "b"), join(root, "gone")].join(
        delimiter,
      ),
      JAVA_HOME: join(root, "jdk"),
      TZDIR: join(root, "tz"),
    },
    windows,
  );
  assert.deepEqual(found, [
    { kind: "node", value: node },
    { kind: "python", value: python },
    { kind: "java", value: java },
    { kind: "zoneinfo", value: join(root, "tz") },
    { kind: "postgres", value: "" },
  ]);
});

test("reads the Windows spelling of PATH", async () => {
  const node = program("a", "node");
  const found = await discover(
    { Path: join(root, "a"), TZDIR: join(root, "gone") },
    windows,
  );
  assert.deepEqual(found, [{ kind: "node", value: node }]);
});

test("follows links for node but keeps Python environments apart", {
  skip: windows && "links need extra rights on Windows",
}, async () => {
  const node = program("a", "node");
  const python = program("a", "python3");
  mkdirSync(join(root, "b"));
  symlinkSync(node, join(root, "b", "node"));
  symlinkSync(python, join(root, "b", "python3"));
  const found = await discover(
    {
      PATH: [join(root, "a"), join(root, "b")].join(delimiter),
      TZDIR: join(root, "gone"),
    },
    windows,
  );
  assert.deepEqual(
    found.map(({ value }) => value),
    [node, python, join(root, "b", "python3")],
  );
});
