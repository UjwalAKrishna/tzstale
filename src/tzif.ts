import { parsePosixTz, posixOffsetAt } from "./offset.ts";

const HEADER_SIZE = 44;

interface Header {
  version: number;
  isutcnt: number;
  isstdcnt: number;
  leapcnt: number;
  timecnt: number;
  typecnt: number;
  charcnt: number;
}

function readHeader(data: Buffer, start: number): Header {
  if (data.toString("latin1", start, start + 4) !== "TZif") {
    throw new Error("Not a TZif file");
  }
  const versionByte = data.readUInt8(start + 4);
  const count = (index: number) => data.readUInt32BE(start + 20 + index * 4);
  return {
    version: versionByte === 0 ? 1 : versionByte - 0x30,
    isutcnt: count(0),
    isstdcnt: count(1),
    leapcnt: count(2),
    timecnt: count(3),
    typecnt: count(4),
    charcnt: count(5),
  };
}

function bodySize(header: Header, timeSize: number): number {
  return (
    header.timecnt * (timeSize + 1) +
    header.typecnt * 6 +
    header.charcnt +
    header.leapcnt * (timeSize + 4) +
    header.isstdcnt +
    header.isutcnt
  );
}

/** UTC offset in seconds that a TZif file (RFC 9636) gives for a UNIX time. */
export function tzifOffsetAt(data: Buffer, at: number): number {
  let start = 0;
  let header = readHeader(data, 0);
  let timeSize = 4;
  // From version 2 on, the 32-bit block is followed by the full 64-bit one.
  if (header.version >= 2) {
    start = HEADER_SIZE + bodySize(header, 4);
    header = readHeader(data, start);
    timeSize = 8;
  }
  const times = start + HEADER_SIZE;
  const indices = times + header.timecnt * timeSize;
  const types = indices + header.timecnt;
  const timeAt = (index: number) =>
    timeSize === 8
      ? Number(data.readBigInt64BE(times + index * 8))
      : data.readInt32BE(times + index * 4);
  const offsetOfType = (type: number) => data.readInt32BE(types + type * 6);

  const { timecnt } = header;
  if (timecnt === 0 || at >= timeAt(timecnt - 1)) {
    const footer =
      timeSize === 8
        ? data
            .toString("latin1", times + bodySize(header, 8))
            .replace(/^\n|\n$/g, "")
        : "";
    if (footer !== "") return posixOffsetAt(parsePosixTz(footer), at);
    return offsetOfType(timecnt === 0 ? 0 : data.readUInt8(types - 1));
  }
  let index = timecnt - 1;
  while (index >= 0 && timeAt(index) > at) index -= 1;
  return offsetOfType(index < 0 ? 0 : data.readUInt8(indices + index));
}
