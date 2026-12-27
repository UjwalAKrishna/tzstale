import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { TABLE } from "../src/table.ts";
import { CURRENT_DATA, fromRepo, OLD_DATA } from "./helpers.ts";

function tzstale(args: string[], env: Record<string, string> = {}) {
  return spawnSync(process.execPath, [fromRepo("src/cli.ts"), ...args], {
    encoding: "utf8",
    env: {
      ...process.env,
      FORCE_COLOR: undefined,
      NO_COLOR: undefined,
      ...env,
    },
  });
}

test("exits 1 and explains stale data", () => {
  const { status, stdout, stderr } = tzstale([
    "--target",
    `zoneinfo=${OLD_DATA}`,
  ]);
  assert.equal(stderr, "");
  assert.equal(status, 1);
  assert.match(stdout, /^STALE {4}zoneinfo, tzdb 2025c/);
  assert.match(
    stdout,
    /America\/Havana +2026-12-01 12:00Z {2}says -05:00 {2}should be -04:00 {2}2026f: Cuba/,
  );
  assert.match(stdout, /To fix: update the operating system's tzdata/);
  assert.match(stdout, /1 runtime checked, 1 stale\./);
});

test("exits 0 when the data is current", () => {
  const { status, stdout } = tzstale(["--target", `zoneinfo=${CURRENT_DATA}`]);
  assert.equal(status, 0);
  assert.match(stdout, /^ok {7}zoneinfo, tzdb 2026f/);
  assert.match(stdout, /1 runtime checked, 0 stale\./);
});

test("--zone limits the verdict to the zones that matter", () => {
  const target = ["--target", `zoneinfo=${OLD_DATA}`];
  assert.equal(tzstale([...target, "--zone", "America/Asuncion"]).status, 0);
  assert.equal(
    tzstale([
      ...target,
      "--zone",
      "America/Asuncion",
      "--zone",
      "America/Havana",
    ]).status,
    1,
  );
});

test("--json has the same verdict and names the source", () => {
  const { status, stdout } = tzstale([
    "--json",
    "--target",
    `zoneinfo=${OLD_DATA}`,
  ]);
  assert.equal(status, 1);
  const report = JSON.parse(stdout);
  assert.equal(report.table.source, TABLE.source);
  assert.equal(report.summary.stale, 1);
  assert.deepEqual(report.runtimes[0].findings.at(-1), {
    zone: "America/Havana",
    at: "2026-12-01T12:00:00Z",
    expected: "-04:00",
    actual: "-05:00",
    release: "2026f",
    released: "2026-10-27",
    summary: "Cuba does not fall back on 2026-11-01 and stays on -04",
  });
});

test("exits 2 when a named runtime could not be checked", () => {
  const { status, stdout } = tzstale([
    "--target",
    "python=tzstale-no-such-python",
    "--target",
    `zoneinfo=${CURRENT_DATA}`,
  ]);
  assert.equal(status, 2);
  assert.match(stdout, /skipped {2}Python {2}tzstale-no-such-python/);
});

test("exits 2 when nothing was found", () => {
  const { status, stdout } = tzstale([], {
    PATH: "",
    Path: "",
    JAVA_HOME: "",
    TZDIR: fromRepo("does-not-exist"),
  });
  assert.equal(status, 2);
  assert.match(stdout, /No runtimes found\./);
});

test("usage errors exit 2 without a report", () => {
  const cases: [string[], RegExp][] = [
    [["--target", "ruby"], /expects one of node, python/],
    [["--target", "node="], /needs a value/],
    [["--zone", "Europe/Paris"], /No rule change is listed/],
    [["--unknown"], /Unknown option/],
    [["path"], /Unexpected argument/],
  ];
  for (const [args, message] of cases) {
    const { status, stdout, stderr } = tzstale(args);
    assert.equal(status, 2, args.join(" "));
    assert.equal(stdout, "");
    assert.match(stderr, message);
  }
});

test("refuses a password in the connection string and does not repeat it", () => {
  for (const value of [
    "postgresql://app:hunter2@db/app",
    "postgresql://app:hunt/er2@db/app",
    "postgresql://db/app?password=hunter2",
    "host=db password = hunter2",
  ]) {
    const { status, stderr } = tzstale(["--target", `postgres=${value}`]);
    assert.equal(status, 2);
    assert.match(stderr, /PGPASSWORD/);
    assert.doesNotMatch(stderr, /hunt/);
  }
});

test("--list prints every change, --version the package version", () => {
  const { status, stdout } = tzstale(["--list"]);
  assert.equal(status, 0);
  for (const { summary } of TABLE.changes) assert.ok(stdout.includes(summary));
  assert.deepEqual(JSON.parse(tzstale(["--list", "--json"]).stdout), TABLE);
  const { version } = JSON.parse(
    readFileSync(fromRepo("package.json"), "utf8"),
  );
  assert.equal(tzstale(["--version"]).stdout.trim(), version);
  assert.match(tzstale(["--help"]).stdout, /^Usage: tzstale/);
});

test("colour is off for pipes and can be forced", () => {
  const args = ["--target", `zoneinfo=${CURRENT_DATA}`];
  const green = "\u001b[32m";
  assert.ok(!tzstale(args).stdout.includes(green));
  assert.ok(tzstale(args, { FORCE_COLOR: "1" }).stdout.includes(green));
  assert.ok(
    !tzstale([...args, "--no-color"], { FORCE_COLOR: "1" }).stdout.includes(
      green,
    ),
  );
});
