// Checks the expectation table against its source.
// usage: node scripts/verify-table.ts <NEWS file> <folder with one unpacked tzdata wheel per subfolder>
//
// - every quote must appear in the section of its release in the NEWS file, with that date
// - every release before a change must give a different answer, and every later one the expected answer
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { isLater, parseOffset } from "../src/check.ts";
import { formatOffset } from "../src/offset.ts";
import { probeZoneinfo } from "../src/probes.ts";
import { TABLE } from "../src/table.ts";

const [newsFile, releasesFolder] = process.argv.slice(2);
if (newsFile === undefined || releasesFolder === undefined) {
  console.error(
    "usage: node scripts/verify-table.ts <NEWS file> <tzdata folder>",
  );
  process.exit(2);
}

const problems: string[] = [];
const squash = (text: string) => text.replace(/\s+/g, " ");

const sections = new Map<string, { date: string; text: string }>();
for (const part of (await readFile(newsFile, "utf8")).split(/^Release /m)) {
  const heading = /^(\d{4}[a-z]+) - (\d{4}-\d{2}-\d{2})/.exec(part);
  if (heading?.[1] !== undefined && heading[2] !== undefined) {
    sections.set(heading[1], { date: heading[2], text: squash(part) });
  }
}
for (const { release, released, quote } of TABLE.changes) {
  const section = sections.get(release);
  if (section === undefined) problems.push(`NEWS has no release ${release}`);
  else if (section.date !== released) {
    problems.push(`${release} is dated ${section.date}, not ${released}`);
  } else if (!section.text.includes(squash(quote))) {
    problems.push(`${release}: quote not found: ${quote}`);
  }
}
const newest = [...sections.keys()][0];
if (newest !== undefined && isLater(newest, TABLE.through)) {
  console.warn(
    `warning: NEWS already lists ${newest}; the table stops at ${TABLE.through}`,
  );
}

const probes = TABLE.changes.flatMap(({ release, probes }) =>
  probes.map((probe) => ({ ...probe, release })),
);
const releases = new Set<string>();
for (const folder of (await readdir(releasesFolder)).sort()) {
  const { tzdb, offsets } = await probeZoneinfo(
    join(releasesFolder, folder, "tzdata", "zoneinfo"),
    probes,
  );
  if (tzdb === null) throw new Error(`${folder} does not name its release`);
  releases.add(tzdb);
  probes.forEach(({ zone, at, offset, release }, index) => {
    const actual = offsets[index] ?? null;
    const matches = actual === parseOffset(offset);
    const shouldMatch = !isLater(release, tzdb);
    if (matches !== shouldMatch) {
      const answer = actual === null ? "no zone" : formatOffset(actual);
      problems.push(
        `${tzdb} gives ${answer} for ${zone} at ${at}; the table says ${offset} since ${release}`,
      );
    }
  });
}
for (const { release } of TABLE.changes) {
  if (!releases.has(release)) problems.push(`no tzdata given for ${release}`);
}
if (![...releases].some((release) => isLater("2025a", release))) {
  problems.push("no tzdata given from before the first change");
}

for (const problem of problems) console.error(problem);
console.log(
  `${TABLE.changes.length} changes, ${probes.length} instants, releases ${[...releases].join(" ")}: ${problems.length} problems`,
);
process.exitCode = problems.length > 0 ? 1 : 0;
