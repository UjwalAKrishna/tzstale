/** Formats seconds east of UTC as ±hh:mm, with seconds only when there are any. */
export function formatOffset(seconds: number): string {
  const sign = seconds < 0 ? "-" : "+";
  const total = Math.abs(seconds);
  const parts = [Math.floor(total / 3600), Math.floor(total / 60) % 60];
  if (total % 60 !== 0) parts.push(total % 60);
  return sign + parts.map((part) => String(part).padStart(2, "0")).join(":");
}

const DAY = 86_400;

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function epochDay(year: number, month: number, day: number): number {
  return Date.UTC(year, month - 1, day) / 1000 / DAY;
}

/** Sunday is 0. 1970-01-01 was a Thursday. */
function weekday(day: number): number {
  return (((day + 4) % 7) + 7) % 7;
}

export function yearOf(epochSeconds: number): number {
  return new Date(epochSeconds * 1000).getUTCFullYear();
}

/** Epoch day of the first `dow` on or after the given date. */
export function dowOnOrAfter(
  year: number,
  month: number,
  day: number,
  dow: number,
): number {
  const start = epochDay(year, month, day);
  return start + ((dow - weekday(start) + 7) % 7);
}

/** Epoch day of the last `dow` on or before a day counted from the month's end (-1 is the last). */
export function dowOnOrBeforeEnd(
  year: number,
  month: number,
  fromEnd: number,
  dow: number,
): number {
  const start = epochDay(year, month, daysInMonth(year, month) + 1 + fromEnd);
  return start - ((weekday(start) - dow + 7) % 7);
}

type DayRule = (year: number) => number;

interface PosixRules {
  standard: number;
  daylight: {
    offset: number;
    start: { day: DayRule; time: number };
    end: { day: DayRule; time: number };
  } | null;
}

function parseTime(text: string): number {
  const match = /^([+-]?)(\d{1,3})(?::(\d{2}))?(?::(\d{2}))?$/.exec(text);
  if (match === null) throw new Error(`Bad time in TZ string: "${text}"`);
  const [, sign, hours, minutes = "0", seconds = "0"] = match;
  const total = Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
  return sign === "-" ? -total : total;
}

function parseDay(text: string): DayRule {
  const month = /^M(\d{1,2})\.([1-5])\.([0-6])$/.exec(text);
  if (month !== null) {
    const [m, week, dow] = [month[1], month[2], month[3]].map(Number) as [
      number,
      number,
      number,
    ];
    return (year) =>
      week === 5
        ? dowOnOrBeforeEnd(year, m, -1, dow)
        : dowOnOrAfter(year, m, 1 + (week - 1) * 7, dow);
  }
  const julian = /^(J?)(\d{1,3})$/.exec(text);
  if (julian === null) throw new Error(`Bad date in TZ string: "${text}"`);
  const day = Number(julian[2]);
  // J days count from 1 and never count 29 February; plain days count from 0 and do.
  return (year) => {
    if (julian[1] !== "J") return epochDay(year, 1, 1) + day;
    const leapShift = daysInMonth(year, 2) === 29 && day >= 60 ? 1 : 0;
    return epochDay(year, 1, 1) + day - 1 + leapShift;
  };
}

function parseSwitch(text: string): { day: DayRule; time: number } {
  const [day = "", time = "2"] = text.split("/");
  return { day: parseDay(day), time: parseTime(time) };
}

export function parsePosixTz(text: string): PosixRules {
  const name = "(?:<[A-Za-z0-9+-]+>|[A-Za-z]{3,})";
  const time = "[+-]?\\d{1,3}(?::\\d{2}){0,2}";
  const match = new RegExp(
    `^${name}(${time})(?:${name}(${time})?,([^,]+),([^,]+))?$`,
  ).exec(text);
  const [, standardText, daylightText, start, end] = match ?? [];
  if (standardText === undefined) {
    throw new Error(`Unsupported TZ string: "${text}"`);
  }
  // POSIX offsets count hours west of UTC.
  const standard = 0 - parseTime(standardText);
  if (start === undefined || end === undefined) {
    return { standard, daylight: null };
  }
  return {
    standard,
    daylight: {
      offset:
        daylightText === undefined
          ? standard + 3600
          : 0 - parseTime(daylightText),
      start: parseSwitch(start),
      end: parseSwitch(end),
    },
  };
}

export function posixOffsetAt(rules: PosixRules, at: number): number {
  const { standard, daylight } = rules;
  if (daylight === null) return standard;
  const year = yearOf(at + standard);
  // The latest switch at or before `at` decides. Last year's switches cover early January.
  let latest = { when: Number.NEGATIVE_INFINITY, offset: standard };
  for (const y of [year - 1, year, year + 1]) {
    const starts = daylight.start.day(y) * DAY + daylight.start.time - standard;
    const ends =
      daylight.end.day(y) * DAY + daylight.end.time - daylight.offset;
    if (starts <= at && starts >= latest.when) {
      latest = { when: starts, offset: daylight.offset };
    }
    // On a tie the start wins, which is how "daylight time all year" is written.
    if (ends <= at && ends > latest.when) {
      latest = { when: ends, offset: standard };
    }
  }
  return latest.offset;
}
