import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { formatOffset, parsePosixTz, posixOffsetAt } from "../src/offset.ts";
import { tzifOffsetAt } from "../src/tzif.ts";
import { at, CURRENT_DATA, OLD_DATA } from "./helpers.ts";

const posix = (rules: string, instant: string) =>
  formatOffset(posixOffsetAt(parsePosixTz(rules), at(instant)));

test("formats offsets", () => {
  assert.equal(formatOffset(0), "+00:00");
  assert.equal(formatOffset(-12_600), "-03:30");
  assert.equal(formatOffset(20_700), "+05:45");
  assert.equal(formatOffset(-17_776), "-04:56:16");
});

test("applies POSIX rules up to the second of the switch", () => {
  const rules = "PST8PDT,M3.2.0,M11.1.0";
  assert.equal(posix(rules, "2026-03-08T09:59:59Z"), "-08:00");
  assert.equal(posix(rules, "2026-03-08T10:00:00Z"), "-07:00");
  assert.equal(posix(rules, "2026-11-01T08:59:59Z"), "-07:00");
  assert.equal(posix(rules, "2026-11-01T09:00:00Z"), "-08:00");
  assert.equal(posix(rules, "2027-01-01T00:00:00Z"), "-08:00");
});

test("handles southern summers, last weeks, named offsets and negative times", () => {
  const sydney = "AEST-10AEDT,M10.1.0,M4.1.0/3";
  assert.equal(posix(sydney, "2027-01-01T00:00:00Z"), "+11:00");
  assert.equal(posix(sydney, "2026-07-01T00:00:00Z"), "+10:00");
  const paris = "CET-1CEST,M3.5.0,M10.5.0/3";
  assert.equal(posix(paris, "2026-10-25T00:59:59Z"), "+02:00");
  assert.equal(posix(paris, "2026-10-25T01:00:00Z"), "+01:00");
  const nuuk = "<-02>2<-01>,M3.5.0/-1,M10.5.0/0";
  assert.equal(posix(nuuk, "2026-03-29T00:59:59Z"), "-02:00");
  assert.equal(posix(nuuk, "2026-03-29T01:00:00Z"), "-01:00");
  assert.equal(posix("<+0545>-5:45", "2026-01-01T00:00:00Z"), "+05:45");
});

test("handles day-of-year rules and daylight time all year", () => {
  const julian = "AAA3BBB,J60/0,300/0";
  assert.equal(posix(julian, "2028-03-01T02:59:59Z"), "-03:00");
  assert.equal(posix(julian, "2028-03-01T03:00:00Z"), "-02:00");
  assert.equal(posix(julian, "2028-10-27T02:00:00Z"), "-03:00");
  const always = "XXX3EDT4,0/0,J365/23";
  for (const instant of ["2026-01-01T04:00:00Z", "2026-12-31T23:00:00Z"]) {
    assert.equal(posix(always, instant), "-04:00");
  }
});

test("rejects malformed POSIX rules", () => {
  for (const text of ["", "PST", "PST8PDT", "PST8PDT,M3.2.0", "A8"]) {
    assert.throws(() => parsePosixTz(text), /Unsupported TZ string/);
  }
  assert.throws(() => parsePosixTz("PST8PDT,M3.9.0,M11.1.0"), /Bad date/);
  assert.throws(() => parsePosixTz("PST8PDT,M3.2.0/x,M11.1.0"), /Bad time/);
});

test("reads TZif files before, inside and after their transitions", () => {
  const offset = (folder: string, zone: string, instant: string) =>
    formatOffset(tzifOffsetAt(readFileSync(join(folder, zone)), at(instant)));
  assert.equal(
    offset(CURRENT_DATA, "Europe/Chisinau", "1800-01-01T00:00:00Z"),
    "+01:55:20",
  );
  assert.equal(
    offset(CURRENT_DATA, "America/Vancouver", "1990-07-01T00:00:00Z"),
    "-07:00",
  );
  assert.equal(
    offset(CURRENT_DATA, "America/Vancouver", "2040-01-01T00:00:00Z"),
    "-07:00",
  );
  assert.equal(
    offset(OLD_DATA, "America/Vancouver", "2040-01-01T00:00:00Z"),
    "-08:00",
  );
  assert.equal(
    offset(CURRENT_DATA, "Etc/UTC", "2026-12-01T00:00:00Z"),
    "+00:00",
  );
});

test("reads a version 1 TZif file and rejects other files", () => {
  const header = Buffer.alloc(44);
  header.write("TZif");
  header.writeUInt32BE(1, 32); // timecnt
  header.writeUInt32BE(2, 36); // typecnt
  header.writeUInt32BE(4, 40); // charcnt
  const body = Buffer.alloc(4 + 1 + 12 + 4);
  body.writeInt32BE(1000, 0);
  body.writeUInt8(1, 4);
  body.writeInt32BE(-3600, 5);
  body.writeInt32BE(7200, 11);
  const file = Buffer.concat([header, body]);
  assert.equal(tzifOffsetAt(file, 999), -3600);
  assert.equal(tzifOffsetAt(file, 1000), 7200);
  assert.throws(() => tzifOffsetAt(Buffer.alloc(60), 0), /Not a TZif file/);
  assert.throws(() => tzifOffsetAt(file.subarray(0, 50), 1000), RangeError);
});
