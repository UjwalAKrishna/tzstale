# Launch pack

Post only after the repository is public, the package is on npm and the site is deployed. Fill in every bracketed placeholder, or delete the sentence. Check the statements about Node.js releases on the day you post.

## Hacker News

Title:

> Show HN: Tzstale – find runtimes that missed the 2026 time zone changes

First comment:

> British Columbia, Alberta, Manitoba, the Northwest Territories, Morocco and Cuba all changed their clock rules in 2026. Each runtime has its own copy of the tz database, so one server can give two answers for the same instant.
>
> tzstale asks Node, Python, Java, the system zoneinfo files and PostgreSQL for the UTC offset at instants where old and new rules differ. It compares offsets, not version strings.
>
> On my machine Java was right and Node was not: on 2026-12-28 the newest Node 22, 24 and 26 still had tzdb 2026e, and Cuba changed in 2026f.
>
> The expected offsets come from the IANA release notes. CI looks up each quote in NEWS and checks each offset against ten tzdata releases, so the release before a change must give a different answer.
>
> Limits: it does not look at libraries that bundle their own data (pytz, chrono-tz, Go's time/tzdata), nor at the Windows registry, and it knows nothing about changes after 2026f until I add them. [Your own reason for building it.]

## Reddit

Read each subreddit's rules on self-promotion before posting; they change.

### r/sysadmin, r/devops

Title: Which of your runtimes still thinks Vancouver is on UTC-8?

> BC, Alberta and Manitoba stopped changing their clocks in 2026. Updating the OS tzdata package fixes some software and not the rest: Node and Java carry their own copy, and PostgreSQL does unless it was built to use the system's.
>
> I wrote a small CLI that asks each of them and lists the wrong answers. `npx tzstale`, exit code 1 when something is stale, `--zone` for the places you care about. It changes nothing.
>
> [repository link]

### r/node, r/java, r/Python, r/PostgreSQL

Use the part about that runtime only: where its data comes from and how to update it.

## X

1. Six places changed their clock rules in 2026. Your OS may know. Does your Node? Your JDK? Your Postgres?
2. `npx tzstale` asks each one for its UTC offset at instants where the old and new rules differ, and lists the wrong answers.
3. Every expected offset comes from the IANA release notes and is checked in CI against the tzdata releases before and after the change.
4. It does not check libraries with their own data, such as pytz or chrono-tz. [repository link]

## LinkedIn

> Old time zone data does not crash. It books the meeting an hour early.
>
> Several Canadian provinces, Morocco and Cuba changed their clock rules in 2026, and every runtime on a server has its own copy of those rules. tzstale is a small open source tool that asks each one and shows which copies are old.
>
> [Your own experience here.] [repository link]

## Directories

Verify that each still accepts submissions: Terminal Trove, Console.dev, AlternativeTo, LibHunt, DevHunt, `awesome-cli-apps`.

## Alternatives, for answering questions

- `zdump -v America/Vancouver` shows the system's rules for one zone. It says nothing about Node, Java or PostgreSQL.
- `java -XshowSettings:locale -version` prints the tzdata version on recent JDKs, and `node -p process.versions.tz` does so for Node. If you know which release you need, that is enough for one runtime.
