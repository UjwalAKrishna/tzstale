import assert from "node:assert/strict";
import { test } from "node:test";
import {
  check,
  isLater,
  judge,
  parseOffset,
  selectZones,
} from "../src/check.ts";
import { formatOffset } from "../src/offset.ts";
import type { Reading } from "../src/probes.ts";
import { TABLE } from "../src/table.ts";
import { CURRENT_DATA, fromRepo, OLD_DATA, PROBES } from "./helpers.ts";

const expected = PROBES.map(({ offset }) => parseOffset(offset));

function judged(change: Partial<Reading>) {
  const reading: Reading = {
    runtimeVersion: "1",
    tzdb: null,
    data: null,
    identity: "x",
    offsets: expected,
    ...change,
  };
  return judge(reading, TABLE.changes, TABLE.through, formatOffset);
}

test("the table is well formed", () => {
  for (const { at, offset } of PROBES) {
    assert.match(at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00Z$/);
    assert.ok(Number.isInteger(Date.parse(at)));
    assert.equal(formatOffset(parseOffset(offset)), offset);
  }
  const last = TABLE.changes.at(-1)?.release;
  assert.equal(last, TABLE.through);
  for (const { release } of TABLE.changes) {
    assert.ok(!isLater(release, TABLE.through));
  }
});

test("orders tzdb releases", () => {
  assert.ok(isLater("2026f", "2026e"));
  assert.ok(isLater("2027a", "2026f"));
  assert.ok(isLater("2026za", "2026z"));
  assert.ok(!isLater("2026f", "2026f"));
  assert.ok(!isLater("unknown", "2026f"));
});

test("matching offsets are ok whatever version is reported", () => {
  assert.equal(judged({}).status, "ok");
  assert.equal(judged({ tzdb: "2019a" }).status, "ok");
});

test("a wrong offset or a missing zone is stale even if the version looks current", () => {
  const wrong = [...expected];
  wrong[0] = -14_400;
  const { status, findings } = judged({ offsets: wrong, tzdb: "2026f" });
  assert.equal(status, "stale");
  assert.equal(findings.length, 1);
  assert.equal(findings[0]?.actual, "-04:00");
  const missing = judged({ offsets: [...expected.slice(0, 1), null] });
  assert.equal(missing.status, "stale");
  assert.equal(missing.findings[0]?.actual, null);
});

test("data newer than the table is not judged", () => {
  const offsets = [...expected];
  offsets[3] = -28_800;
  assert.equal(judged({ offsets, tzdb: "2027a" }).status, "newer");
});

test("selects zones and rejects unlisted ones", () => {
  const table = selectZones(TABLE, ["Europe/Chisinau", "America/Havana"]);
  assert.deepEqual(
    table.changes.map(({ release, probes }) => [release, probes.length]),
    [
      ["2026a", 2],
      ["2026f", 1],
    ],
  );
  assert.throws(() => selectZones(TABLE, ["Europe/Paris"]), /Europe\/Paris/);
});

test("finds old zoneinfo files and accepts current ones", async () => {
  const { runtimes, summary, complete } = await check(TABLE, [
    { kind: "zoneinfo", value: OLD_DATA },
    { kind: "zoneinfo", value: CURRENT_DATA },
  ]);
  assert.deepEqual(
    runtimes.map(({ status, tzdb }) => [status, tzdb]),
    [
      ["stale", "2025c"],
      ["ok", "2026f"],
    ],
  );
  const releases = new Set(runtimes[0]?.findings.map(({ release }) => release));
  assert.deepEqual(
    [...releases],
    ["2026a", "2026b", "2026c", "2026d", "2026e", "2026f"],
  );
  assert.deepEqual(summary, {
    checked: 2,
    ok: 1,
    stale: 1,
    newer: 0,
    skipped: 0,
  });
  assert.equal(complete, true);
});

test("an empty or missing directory is skipped, not passed", async () => {
  for (const value of [fromRepo("src"), fromRepo("does-not-exist")]) {
    const { runtimes, complete } = await check(TABLE, [
      { kind: "zoneinfo", value },
    ]);
    assert.equal(runtimes[0]?.status, "skipped");
    assert.equal(complete, false);
  }
});

test("one missing zone in a real zoneinfo directory is stale", async () => {
  const table = structuredClone(selectZones(TABLE, ["America/Coyhaique"]));
  for (const change of table.changes) {
    for (const probe of change.probes) probe.zone = "America/Not_There";
  }
  const { runtimes } = await check(table, [
    { kind: "zoneinfo", value: OLD_DATA },
  ]);
  assert.equal(runtimes[0]?.status, "stale");
  assert.equal(runtimes[0]?.findings[0]?.actual, null);
});

test("a named kind that is not on the machine makes the check incomplete", async () => {
  const { runtimes, summary, complete } = await check(
    TABLE,
    [
      { kind: "zoneinfo", value: CURRENT_DATA },
      { kind: "java", value: null },
    ],
    { PATH: "" },
  );
  assert.equal(complete, false);
  assert.equal(summary.ok, 1);
  assert.equal(runtimes[1]?.reason, "none found on this machine");
});

test("the same installation named twice is reported once", async () => {
  const target = { kind: "node", value: process.execPath } as const;
  const { runtimes, complete } = await check(TABLE, [target, target]);
  assert.equal(runtimes.length, 1);
  assert.equal(complete, true);
});
