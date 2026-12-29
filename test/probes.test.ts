import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { check, parseOffset } from "../src/check.ts";
import {
  parseReading,
  postgresQuery,
  probeNode,
  probePostgres,
  probePython,
} from "../src/probes.ts";
import { TABLE } from "../src/table.ts";
import {
  CURRENT_DATA,
  firstWorking,
  OLD_DATA,
  PROBES,
  PYTHON,
  skipUnless,
} from "./helpers.ts";

const expected = PROBES.map(({ offset }) => parseOffset(offset));

/** Runs `body` with changed environment variables, which child processes inherit. */
async function withEnv(
  changes: Record<string, string>,
  body: () => Promise<void>,
): Promise<void> {
  const before = { ...process.env };
  Object.assign(process.env, changes);
  try {
    await body();
  } finally {
    for (const name of Object.keys(changes)) {
      if (before[name] === undefined) delete process.env[name];
      else process.env[name] = before[name];
    }
  }
}

test("asks a real Node.js, which agrees with Intl in this process", async () => {
  const reading = await probeNode(process.execPath, PROBES);
  assert.equal(reading.runtimeVersion, process.versions.node);
  assert.equal(reading.tzdb, process.versions.tz);
  PROBES.forEach(({ zone, at }, index) => {
    const name = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      timeZoneName: "longOffset",
    })
      .formatToParts(new Date(at))
      .find(({ type }) => type === "timeZoneName")?.value;
    const text = name === "GMT" ? "+00:00" : name?.slice(3);
    assert.equal(reading.offsets[index], parseOffset(text ?? ""), zone);
  });
});

test("a zone Node.js does not know is null", async () => {
  const probes = [
    { zone: "America/Nowhere", at: "2026-12-01T12:00:00Z", offset: "+00:00" },
    { zone: "UTC", at: "2026-12-01T00:00:00Z", offset: "+00:00" },
  ];
  const { offsets } = await probeNode(process.execPath, probes);
  assert.deepEqual(offsets, [null, 0]);
});

const python = PYTHON as string;
const needsPython = { skip: skipUnless("python", PYTHON !== null) };

test("asks a real Python with old and current data", needsPython, async () => {
  await withEnv({ PYTHONTZPATH: CURRENT_DATA }, async () => {
    const reading = await probePython(python, PROBES);
    assert.deepEqual(reading.offsets, expected);
    assert.equal(reading.tzdb, "2026f");
    assert.equal(reading.data, CURRENT_DATA);
  });
  await withEnv({ PYTHONTZPATH: OLD_DATA }, async () => {
    const { runtimes } = await check(TABLE, [
      { kind: "python", value: python },
    ]);
    assert.equal(runtimes[0]?.status, "stale");
    assert.equal(runtimes[0]?.findings.length, 9);
  });
});

test(
  "does not run Python files from the current directory",
  needsPython,
  async () => {
    const directory = mkdtempSync(join(tmpdir(), "tzstale-"));
    const before = process.cwd();
    writeFileSync(join(directory, "json.py"), "raise SystemExit('hijacked')");
    try {
      process.chdir(directory);
      await withEnv({ PYTHONTZPATH: CURRENT_DATA }, async () => {
        const reading = await probePython(python, PROBES);
        assert.deepEqual(reading.offsets, expected);
      });
    } finally {
      process.chdir(before);
      rmSync(directory, { recursive: true });
    }
  },
);

test("rejects answers that are not a reading", () => {
  assert.throws(() => parseReading("hello", 1), /did not print JSON/);
  for (const offsets of [[], [1, 2], ["0"], [0.5], null]) {
    assert.throws(
      () => parseReading(JSON.stringify({ offsets }), 1),
      /unexpected answer/,
    );
  }
  assert.throws(() => parseReading("null", 1), /unexpected answer/);
});

test("a program that fails or does not exist is skipped with the reason", async () => {
  const { runtimes } = await check(TABLE, [
    { kind: "node", value: "tzstale-no-such-program" },
    { kind: "java", value: process.execPath },
  ]);
  assert.match(runtimes[0]?.reason ?? "", /cannot run it \(ENOENT\)/);
  assert.equal(runtimes[1]?.status, "skipped");
});

test("the PostgreSQL query asks for every instant", () => {
  const query = postgresQuery(PROBES);
  for (const { zone, at } of PROBES) {
    assert.ok(query.includes(`'${zone}', '${at}'::timestamptz`));
  }
});

const psql = firstWorking(["psql"], ["--version"]);

test("a PostgreSQL server that does not answer is skipped", {
  skip: skipUnless("psql", psql !== null),
}, async () => {
  const { runtimes, complete } = await check(TABLE, [
    { kind: "postgres", value: "host=127.0.0.1 port=18919" },
  ]);
  assert.equal(runtimes[0]?.status, "skipped");
  assert.equal(complete, false);
});

// CI starts one old and one current server. See .github/workflows/ci.yml.
const servers = process.env.TZSTALE_TEST_POSTGRES;

test("asks real PostgreSQL servers", {
  skip: skipUnless("postgres", servers !== undefined),
}, async () => {
  const { old, current } = JSON.parse(servers as string);
  const reading = await probePostgres(old, PROBES);
  assert.match(reading.runtimeVersion ?? "", /^\d+\.\d+$/);
  // The image is from 2024: Paraguay still falls back and Aysén has no zone.
  assert.equal(reading.offsets[0], -14_400);
  assert.equal(reading.offsets[1], null);
  const { runtimes } = await check(TABLE, [
    { kind: "postgres", value: old },
    { kind: "postgres", value: current },
  ]);
  assert.equal(runtimes[0]?.status, "stale");
  assert.equal(runtimes[0]?.findings.length, PROBES.length);
  assert.ok(["ok", "stale"].includes(runtimes[1]?.status ?? ""));
  assert.ok(
    (runtimes[1]?.findings.length ?? 99) < PROBES.length,
    "a current image must know more changes than the 2024 one",
  );
});
