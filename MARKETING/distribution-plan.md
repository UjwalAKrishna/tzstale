# Distribution plan

Work through the steps in order. Items marked "verify" depend on a third party and were not tested.

## Timing

The 2026 changes in Canada and Cuba make old data wrong from 2026-11-01 until clocks go forward in mid-March 2027. After that the same data looks right again until November. Publish and announce early in that window.

## Repository metadata

Description:

> CLI that finds runtimes with stale time zone data: Node, Python, Java, system zoneinfo and PostgreSQL, checked against the 2025-2026 rule changes.

Topics: `timezone`, `tzdata`, `tzdb`, `iana`, `zoneinfo`, `icu`, `dst`, `java`, `python`, `postgresql`, `nodejs`, `typescript`, `cli`, `ci`

## 1. Before the release

- [ ] Read [`NEWS`](https://data.iana.org/time-zones/tzdb/NEWS) again. If there is a release after 2026f, update the table as CONTRIBUTING describes
- [ ] Run `npx tzstale` with the current Node.js releases. If one ships tzdb 2026f by then, update the sentence about Node.js in the README and the FAQ on the website

## 2. Make the repository public

npm does not generate provenance for private repositories, and `release.yml` publishes with `--provenance`.

- [ ] Check the history for anything that should not be public
- [ ] Settings > General > Change visibility
- [ ] Enable private vulnerability reporting (SECURITY.md points to it)

## 3. npm

- [ ] `npm view tzstale` still returns "not found" (it did on 2026-12-28)
- [ ] GitHub: Settings > Environments, create `npm`; add a short-lived npm token as the secret `NPM_TOKEN` for the first release
- [ ] After the first release: npmjs.com > package settings > trusted publisher: owner `UjwalAKrishna`, repository `tzstale`, workflow `release.yml`, environment `npm`. Then delete the secret and revoke the token

## 4. Release v1.0.0

- [ ] Put the release date in `CHANGELOG.md`
- [ ] Merge `develop` into `main` through a pull request
- [ ] Tag `main` with `v1.0.0` and push the tag; `release.yml` publishes to npm and creates the GitHub Release
- [ ] In an empty directory, run `npx tzstale --version`

## 5. Cloudflare Pages

- [ ] `npx wrangler pages project create tzstale --production-branch main`
- [ ] `npx wrangler pages deploy website --project-name tzstale`
- [ ] Check that the address is `https://tzstale.pages.dev`. If it is not, replace the URL in `website/`, `package.json` and `scripts/demo/capture.mjs`, and record the demo again
- [ ] Set the repository homepage and upload `assets/og-preview.png` as the social preview

## 6. Announce

Use `launch-pack.md`. One channel at a time, and stay around to answer.

These open issues, read on 2026-12-28, are about the same rule changes. Do not post an advert in them. Comment only if tzstale answers a question asked there, and say that you wrote it.

- home-assistant/core#190078: Alberta and British Columbia are an hour off
- nextcloud/calendar#9142: calendar shows Vancouver at UTC-8 after 2026-11-01. The calendar bundles its own data, which tzstale does not check
- pola-rs/polars#31732: wrong offsets for the 2026 changes. Polars uses chrono-tz, which tzstale does not check

## Keeping it useful

The table is the product. Watch the `tz-announce` list, and release a new version for each tzdb release that changes future timestamps.
