import { dowOnOrAfter, dowOnOrBeforeEnd, yearOf } from "./offset.ts";

const DAY = 86_400;

class Reader {
  readonly #data: Buffer;
  #position = 0;

  constructor(data: Buffer) {
    this.#data = data;
  }

  #advance(size: number): number {
    const start = this.#position;
    this.#position += size;
    return start;
  }

  byte(): number {
    return this.#data.readUInt8(this.#advance(1));
  }

  signedByte(): number {
    return this.#data.readInt8(this.#advance(1));
  }

  short(): number {
    return this.#data.readUInt16BE(this.#advance(2));
  }

  int(): number {
    return this.#data.readInt32BE(this.#advance(4));
  }

  text(): string {
    return this.bytes(this.short()).toString("utf8");
  }

  bytes(size: number): Buffer {
    const start = this.#advance(size);
    if (this.#position > this.#data.length) {
      throw new Error("tzdb.dat ends too early");
    }
    return this.#data.subarray(start, this.#position);
  }

  /** Whole quarter hours take one byte; anything else follows as an int. */
  offset(): number {
    const quarters = this.signedByte();
    return quarters === 127 ? this.int() : quarters * 900;
  }

  epochSecond(): number {
    const high = this.byte();
    if (high === 255) {
      return Number(this.#data.readBigInt64BE(this.#advance(8)));
    }
    const quarters = high * 65_536 + this.short();
    return quarters * 900 - 4_575_744_000;
  }

  list<T>(size: number, read: () => T): T[] {
    return Array.from({ length: size }, read);
  }
}

interface YearlyRule {
  month: number;
  day: number;
  dow: number | null;
  time: number;
  /** Seconds to subtract from the rule's local time to get UTC. */
  timeOffset: number;
  after: number;
}

function readYearlyRule(reader: Reader): YearlyRule {
  const data = reader.int();
  const dow = (data >>> 19) & 7;
  const timeByte = (data >>> 14) & 31;
  const timeKind = (data >>> 12) & 3;
  const standardByte = (data >>> 4) & 255;
  const beforeByte = (data >>> 2) & 3;
  const afterByte = data & 3;
  const time = timeByte === 31 ? reader.int() : timeByte * 3600;
  const standard =
    standardByte === 255 ? reader.int() : (standardByte - 128) * 900;
  const before = beforeByte === 3 ? reader.int() : standard + beforeByte * 1800;
  const after = afterByte === 3 ? reader.int() : standard + afterByte * 1800;
  return {
    month: data >>> 28,
    day: ((data >>> 22) & 63) - 32,
    // Java counts Monday as 1 and Sunday as 7; 0 means a fixed date.
    dow: dow === 0 ? null : dow % 7,
    time,
    timeOffset: [0, before, standard][timeKind] ?? 0,
    after,
  };
}

function ruleInstant(rule: YearlyRule, year: number): number {
  let day: number;
  if (rule.dow === null) {
    // A negative day counts back from the end of the month.
    const [month, dayOfMonth] =
      rule.day < 0 ? [rule.month, rule.day + 1] : [rule.month - 1, rule.day];
    day = Date.UTC(year, month, dayOfMonth) / 1000 / DAY;
  } else if (rule.day < 0) {
    day = dowOnOrBeforeEnd(year, rule.month, rule.day, rule.dow);
  } else {
    day = dowOnOrAfter(year, rule.month, rule.day, rule.dow);
  }
  return day * DAY + rule.time - rule.timeOffset;
}

function zoneOffsetAt(data: Buffer, at: number): number {
  const reader = new Reader(data);
  if (reader.byte() !== 1) throw new Error("Unknown zone record in tzdb.dat");
  // Changes of standard time are listed first. Only the total offset matters here.
  const standardChanges = reader.int();
  reader.list(standardChanges, () => reader.epochSecond());
  reader.list(standardChanges + 1, () => reader.offset());
  const count = reader.int();
  const times = reader.list(count, () => reader.epochSecond());
  const offsets = reader.list(count + 1, () => reader.offset());
  const rules = reader.list(reader.byte(), () => readYearlyRule(reader));

  let index = 0;
  while (index < count && (times[index] as number) <= at) index += 1;
  let offset = offsets[index] as number;
  if (index === count && rules.length > 0) {
    let latest = times[count - 1] ?? Number.NEGATIVE_INFINITY;
    const year = yearOf(at);
    for (const y of [year - 1, year, year + 1]) {
      for (const rule of rules) {
        const when = ruleInstant(rule, y);
        if (when <= at && when > latest) {
          latest = when;
          offset = rule.after;
        }
      }
    }
  }
  return offset;
}

export interface JavaZones {
  version: string;
  zones: string[];
  offsetAt(zone: string, at: number): number | null;
}

/** Reads the time zone file that java.time loads, lib/tzdb.dat. */
export function parseTzdbDat(data: Buffer): JavaZones {
  const reader = new Reader(data);
  if (reader.byte() !== 1 || reader.text() !== "TZDB") {
    throw new Error("Not a tzdb.dat file");
  }
  const versions = reader.list(reader.short(), () => reader.text());
  const regions = reader.list(reader.short(), () => reader.text());
  const rules = reader.list(reader.short(), () => reader.bytes(reader.short()));
  const records = new Map<string, Buffer>();
  // Java uses the last version in the file. In practice there is one.
  for (const _version of versions) {
    records.clear();
    for (let left = reader.short(); left > 0; left -= 1) {
      const region = regions[reader.short()];
      const rule = rules[reader.short()];
      if (region === undefined || rule === undefined) {
        throw new Error("tzdb.dat refers to a zone it does not contain");
      }
      records.set(region, rule);
    }
  }
  const version = versions.at(-1);
  if (version === undefined) throw new Error("tzdb.dat names no version");
  return {
    version,
    zones: [...records.keys()],
    offsetAt(zone, at) {
      const record = records.get(zone);
      return record === undefined ? null : zoneOffsetAt(record, at);
    },
  };
}
