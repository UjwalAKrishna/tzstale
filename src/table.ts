/** One question put to a runtime: the UTC offset of `zone` at the instant `at`. */
export interface Probe {
  zone: string;
  /** UTC instant, always in the form 2026-12-01T12:00:00Z. */
  at: string;
  /** Offset under the current rules, as ±hh:mm. */
  offset: string;
}

export interface RuleChange {
  /** The tzdb release that first carries the change. */
  release: string;
  /** Date of that release. */
  released: string;
  summary: string;
  /** Sentence from the release's section of the IANA NEWS file. */
  quote: string;
  probes: Probe[];
}

export interface Table {
  /** Last tzdb release that was read for this table. */
  through: string;
  /** Day the release notes were read. */
  checked: string;
  source: string;
  changes: RuleChange[];
}

/**
 * Every row was taken from the release notes at `source`. scripts/verify-table.ts checks the quotes
 * against that file and the offsets against the tzdata releases before and after each change.
 */
export const TABLE: Table = {
  through: "2026f",
  checked: "2026-12-28",
  source: "https://data.iana.org/time-zones/tzdb/NEWS",
  changes: [
    {
      release: "2025a",
      released: "2025-01-15",
      summary: "Paraguay stays on -03 all year",
      quote:
        "Paraguay stopped changing its clocks after the spring-forward transition on 2024-10-06, so it is now permanently at -03.",
      probes: [
        {
          zone: "America/Asuncion",
          at: "2025-07-01T12:00:00Z",
          offset: "-03:00",
        },
      ],
    },
    {
      release: "2025b",
      released: "2025-03-22",
      summary: "Chile's Aysén Region has its own zone and stays on -03",
      quote:
        "Chile's Aysén Region moves from -04/-03 to -03 year-round, joining Magallanes Region.",
      probes: [
        {
          zone: "America/Coyhaique",
          at: "2025-07-01T12:00:00Z",
          offset: "-03:00",
        },
      ],
    },
    {
      release: "2026a",
      released: "2026-03-01",
      summary: "Moldova changes its clocks one hour later, at EU times",
      quote:
        "Since 2022 Moldova has observed EU transition times, that is, it has sprung forward at 03:00, not 02:00, and has fallen back at 04:00, not 03:00.",
      probes: [
        {
          zone: "Europe/Chisinau",
          at: "2026-03-29T00:30:00Z",
          offset: "+02:00",
        },
        {
          zone: "Europe/Chisinau",
          at: "2026-10-25T00:30:00Z",
          offset: "+03:00",
        },
      ],
    },
    {
      release: "2026b",
      released: "2026-04-22",
      summary: "British Columbia stays on -07 all year",
      quote:
        "British Columbia’s 2026-03-08 spring forward was its last foreseeable clock change, as it moved to permanent -07 thereafter.",
      probes: [
        {
          zone: "America/Vancouver",
          at: "2026-12-01T12:00:00Z",
          offset: "-07:00",
        },
      ],
    },
    {
      release: "2026c",
      released: "2026-07-08",
      summary: "Alberta stays on -06 all year",
      quote:
        "Alberta’s 2026-03-08 spring forward was its last foreseeable clock change, as it moved to permanent -06 thereafter.",
      probes: [
        {
          zone: "America/Edmonton",
          at: "2026-12-01T12:00:00Z",
          offset: "-06:00",
        },
      ],
    },
    {
      release: "2026c",
      released: "2026-07-08",
      summary: "Morocco and Western Sahara move to +00 all year",
      quote:
        "Morocco plans to move back to permanent UTC, without daylight saving time transitions, on 2026-09-20 at 02:00. This also affects Western Sahara.",
      probes: [
        {
          zone: "Africa/Casablanca",
          at: "2026-12-01T12:00:00Z",
          offset: "+00:00",
        },
        {
          zone: "Africa/El_Aaiun",
          at: "2026-12-01T12:00:00Z",
          offset: "+00:00",
        },
      ],
    },
    {
      release: "2026d",
      released: "2026-09-11",
      summary: "Canada's Northwest Territories stay on -06 all year",
      quote:
        "Canada’s Northwest Territories will not fall back on 2026-11-01 and will stay on -06 year-round, matching Alberta’s recent change.",
      probes: [
        {
          zone: "America/Inuvik",
          at: "2026-12-01T12:00:00Z",
          offset: "-06:00",
        },
      ],
    },
    {
      release: "2026e",
      released: "2026-09-29",
      summary: "Manitoba stays on -05 all year",
      quote:
        "Manitoba’s 2026-03-08 spring forward was its last foreseeable clock change, as it moved to permanent -05 thereafter.",
      probes: [
        {
          zone: "America/Winnipeg",
          at: "2026-12-01T12:00:00Z",
          offset: "-05:00",
        },
      ],
    },
    {
      release: "2026f",
      released: "2026-10-27",
      summary: "Cuba does not fall back on 2026-11-01 and stays on -04",
      quote:
        "Cuba will not fall back to -05 on 2026-11-01 and instead plans to maintain -04 through 2027-11-07.",
      probes: [
        {
          zone: "America/Havana",
          at: "2026-12-01T12:00:00Z",
          offset: "-04:00",
        },
      ],
    },
  ],
};
