import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { formatOffset } from "../src/offset.ts";
import { probeJava } from "../src/probes.ts";
import { parseTzdbDat } from "../src/tzdbdat.ts";
import { at, firstWorking, fromRepo, PROBES, skipUnless } from "./helpers.ts";

const java = firstWorking(
  [
    ...(process.env.JAVA_HOME ? [join(process.env.JAVA_HOME, "bin/java")] : []),
    "java",
  ],
  ["-version"],
);
// Running a source file needs the compiler, which a JRE does not have.
const jdk =
  java !== null &&
  spawnSync(java, ["--list-modules"], { encoding: "utf8" }).stdout.includes(
    "jdk.compiler@",
  );

/** Writes the parts of the tzdb.dat format that the tests need. */
class Writer {
  #parts: Buffer[] = [];
  byte(value: number): this {
    this.#parts.push(Buffer.from([value & 255]));
    return this;
  }
  short(value: number): this {
    return this.byte(value >> 8).byte(value);
  }
  int(value: number): this {
    const buffer = Buffer.alloc(4);
    buffer.writeInt32BE(value);
    this.#parts.push(buffer);
    return this;
  }
  text(value: string): this {
    this.short(Buffer.byteLength(value));
    this.#parts.push(Buffer.from(value));
    return this;
  }
  blob(value: Buffer): this {
    this.short(value.length);
    this.#parts.push(value);
    return this;
  }
  done(): Buffer {
    return Buffer.concat(this.#parts);
  }
}

const fixedZone = (quarters: number) =>
  new Writer().byte(1).int(0).byte(quarters).int(0).byte(quarters).byte(0);

const file = (zones: Record<string, Buffer>) => {
  const names = Object.keys(zones);
  const writer = new Writer().byte(1).text("TZDB").short(1).text("2026f");
  writer.short(names.length);
  for (const name of names) writer.text(name);
  writer.short(names.length);
  for (const name of names) writer.blob(zones[name] as Buffer);
  writer.short(names.length);
  names.forEach((_, index) => {
    writer.short(index).short(index);
  });
  return writer.done();
};

test("reads a tzdb.dat with fixed zones", () => {
  const parsed = parseTzdbDat(
    file({
      "Test/West": fixedZone(-20).done(),
      "Test/East": fixedZone(23).done(),
    }),
  );
  assert.equal(parsed.version, "2026f");
  assert.deepEqual(parsed.zones, ["Test/West", "Test/East"]);
  assert.equal(parsed.offsetAt("Test/West", 0), -18_000);
  assert.equal(parsed.offsetAt("Test/East", 0), 20_700);
  assert.equal(parsed.offsetAt("Test/None", 0), null);
});

test("applies yearly rules after the last listed change", () => {
  // Rule word: month, day + 32, weekday, hour, time kind (0 UTC), standard, before, after.
  const rule = (month: number, before: number, after: number) =>
    (month << 28) |
    ((-1 + 32) << 22) |
    (7 << 19) |
    (1 << 14) |
    ((4 + 128) << 4) |
    (before << 2) |
    after |
    0;
  const first = (at("2020-03-29T01:00:00Z") + 4_575_744_000) / 900;
  const zone = new Writer()
    .byte(1)
    .int(0)
    .byte(4)
    .int(1)
    .byte(first >> 16)
    .short(first & 0xffff)
    .byte(4)
    .byte(8)
    .byte(2)
    .int(rule(3, 0, 2))
    .int(rule(10, 2, 0))
    .done();
  const parsed = parseTzdbDat(file({ "Test/Paris": zone }));
  const offset = (instant: string) =>
    formatOffset(parsed.offsetAt("Test/Paris", at(instant)) as number);
  assert.equal(offset("2020-03-29T00:59:59Z"), "+01:00");
  assert.equal(offset("2020-03-29T01:00:00Z"), "+02:00");
  assert.equal(offset("2026-10-25T00:59:59Z"), "+02:00");
  assert.equal(offset("2026-10-25T01:00:00Z"), "+01:00");
  assert.equal(offset("2027-01-01T00:00:00Z"), "+01:00");
  assert.equal(offset("2027-03-28T01:00:00Z"), "+02:00");
});

test("rejects damaged and foreign files", () => {
  const good = file({ "Test/West": fixedZone(-20).done() });
  assert.throws(() => parseTzdbDat(Buffer.from("PK\x03\x04")), /Not a tzdb/);
  assert.throws(() => parseTzdbDat(good.subarray(0, good.length - 10)));
});

test("probes the installed Java", {
  skip: skipUnless("java", java !== null),
}, async () => {
  const reading = await probeJava(java as string, PROBES);
  assert.match(reading.runtimeVersion ?? "", /^\d+/);
  assert.match(reading.tzdb ?? "", /^\d{4}[a-z]+$/);
  assert.equal(reading.offsets.length, PROBES.length);
});

test("agrees with java.time for every zone", {
  skip: skipUnless("jdk", jdk),
}, async () => {
  const run = spawnSync(
    java as string,
    [fromRepo("test/fixtures/Offsets.java")],
    {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  assert.equal(run.status, 0, run.stderr);
  const { data } = await probeJava(java as string, PROBES);
  const parsed = parseTzdbDat(readFileSync(data as string));
  let compared = 0;
  const wrong: string[] = [];
  for (const line of run.stdout.trim().split(/\r?\n/)) {
    const [zone = "", instant, expected] = line.split(" ");
    const actual = parsed.offsetAt(zone, Number(instant));
    // ZoneId also lists aliases such as SystemV names, which the file does not hold.
    if (actual === null) continue;
    compared += 1;
    if (actual !== Number(expected)) wrong.push(`${line}, got ${actual}`);
  }
  assert.deepEqual(wrong.slice(0, 10), []);
  assert.ok(compared > 50_000, `only ${compared} comparisons`);
});
