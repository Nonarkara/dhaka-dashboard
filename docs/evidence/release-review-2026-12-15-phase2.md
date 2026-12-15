# Independent design review — Phase 2 candidate 52a7ecf (2026-12-15)

Reviewer: opencode independent subagent reviewer (Muse Ember 1.1 Free). I did
not write commits c069cc4, fc9fa5c, 826b275, 88f0c1f, 94bd373 or 52a7ecf.
Files changed by this review are only `design/release-review.json` and this
note. No commit, push or deploy.

Candidate HEAD: `52a7ecfcf27039997520a8731dcf3a521b43139f`
Trees (computed by me, `git rev-parse HEAD:public HEAD:src`):
public `adde9f058e0b7676d87d0821c86fd5e68fdfce87`,
src `ce716639efb2df24a7aaa7f180994f4f96ad202f`.
Previously reviewed trees at 96c7d1f (reviewed in 4605a9d): public
`4967319fcfcf24c10acdb7edb92b82687bd926f9`, src
`4a8a6fbbb2ff1764b139a73604cb795cdde7d72f`.

## Delta establishment (my own git inspection)

- `git diff --stat 96c7d1f..HEAD`: 43 files, +2391/−1631. By commit:
  c069cc4 constants extraction + `test-constants` guard; fc9fa5c upstream
  URLs via Env vars + `wrangler.toml [vars]`; 826b275 `test-gibs-png`;
  88f0c1f walk-paper regex follow; 94bd373 helpers split
  (`src/http.ts`, `src/upstream.ts`, `src/gibs.ts`, `src/geo.ts`,
  `src/env.ts`); 52a7ecf routes split (`src/routes/*.ts` behind
  `RouteContext`; `src/index.ts` 1624 → 134 lines).
- Public surface, read in full by me: `git diff 96c7d1f..HEAD -- public/`
  touches only 4 files — `app.js` (build stamp + BST const block, below),
  `index.html` and `parliament-reference.html` (stamp `?v=` queries only),
  `research.html` (stamps + numeral, below). **No CSS file is in the diff**
  (`git diff -- public/*.css` is empty), so every layout, palette, type and
  spacing declaration reviewed at 96c7d1f is byte-identical at HEAD.
- `README.md` (35-suite prose) and `src/build-id.ts` (stamp string only;
  `ATLAS_VERSION` untouched) also changed. No other public file changed.

## Route-split fidelity (my verification method)

Extracted the old dispatch order from `git show 96c7d1f:src/index.ts`
(30 `if (url.pathname === …)` sites, lines 645–1594) and compared it with
`src/index.ts` ROUTES (29 handlers, lines 30–37) plus every
`url.pathname ===` in `src/routes/*.ts`:

- **Set identity:** `diff` of the sorted pathname expressions (28 string
  literals + `BUILDINGS_PMTILES_PATH` + `WATERWAYS_PMTILES_PATH`) between
  old index and new `src/index.ts` + `src/routes/` is empty — all 30
  matched exactly once, no duplicate, no omission, no new path. The two
  PMTiles constants keep their old values (old index lines 32–34;
  `src/routes/pmtile.ts:8–11`).
- **Order:** ROUTES preserves the old order handler-for-handler
  (pmtile paths → buildings → health → areas → districts → at-this-point →
  weather → air → rainfall → **wind → fires** → instruments → environment →
  earthquake → search → export → watch → outlook → rivers → shelters →
  ffwc → economy → people → population → facilities → sources → history →
  collage → transit). One transposition: old order had fires (line 946)
  before wind (line 957); new ROUTES has `handleWind` before
  `handleFires`. Both match disjoint exact pathnames
  (`/api/atlas/wind` vs `/api/atlas/fires`, `src/routes/weather.ts:161,195`)
  and return `null` on non-match (`:189`, `:204`), so the swap has no
  observable effect. Every one of the 29 handlers in `src/routes/*.ts`
  ends in `return null` fallthrough (my grep) and `src/index.ts:115–118`
  returns the first non-null response, matching the old sequential-if
  semantics.
- **Watch self-fetch:** old `worker.fetch(new Request(new
  URL(path, request.url), { headers: request.headers }), env)`
  (old index, watch block) is now `ctx.selfFetch` defined identically at
  `src/index.ts:113` and consumed at `src/routes/watch.ts:12` with the same
  `/api/atlas/air-quality` and `/api/atlas/weather` paths. Equivalent.
- Preflight, rate-limit gate and static-asset fallback with security
  headers are unchanged in `src/index.ts:74–131` (rate limit now reads
  `RATE_LIMIT_CONFIG` from constants; value checked below).

## Env-URL defaults (my spot checks vs 96c7d1f literals)

Every `env.X ?? default` site in `src/`:
open-meteo base ×4 (`src/routes/weather.ts:19,126,168`,
`src/routes/dhaka.ts:34`) default `https://api.open-meteo.com` — exact old
literals (old index 816, 915, 964, 1233); air base
(`weather.ts:67`, `src/outlook.ts:207`) `https://air-quality-api.open-meteo.com`
— old 860 / old outlook 206; flood base (`outlook.ts:207`)
`https://flood-api.open-meteo.com` — old outlook 206; rainviewer
(`src/gibs.ts:162`) `https://api.rainviewer.com/public/weather-maps.json` —
old 543; USGS (`src/routes/misc.ts:29`) — old 1043 verbatim; nominatim
(`misc.ts:73`) `https://nominatim.openstreetmap.org/search` — old 1083;
worldbank (`src/instruments.ts:74`) `https://api.worldbank.org/v2/country/BGD/indicator`
— old instruments 73. `wrangler.toml [vars]` sets each var to that same
value, so deployed and unset behaviour coincide at these sites.
GIBS: `src/gibs.ts:115` threads `env?.GIBS_BASE_URL ?? GIBS_BASE` into
`gibsTemplate`/`gibsTileAvailable`; `GIBS_BASE` in `src/satellite.ts:38` is
the exact old literal (old index 419 / old satellite 37), deduped to the
satellite module as claimed; the wrangler var equals it.
**Currency caveat (non-design):** `src/instruments.ts:61` uses the single
`CURRENCY_API_BASE` URL when the var is set and the two-entry `FX_URLS`
fallback only when unset. `wrangler.toml` sets the var to
`https://latest.currency-api.pages.dev`, so a deployed worker loses the
jsDelivr primary fallback (`FX_URLS[0]`) that 96c7d1f had. The var value
itself reconstructs `FX_URLS[1]` exactly. Intent is unverifiable from the
repo; recorded here and in `sourceTruthAndContent`, not as a design-slop
finding (no pattern in the catalogue describes an upstream fallback list).
Stale pointer, same class: `wrangler.toml` says to add CSP hosts in
`src/index.ts (SECURITY_HEADERS)`; they now live in `src/http.ts`
(`src/env.ts` says so correctly).

## Constants (values vs 96c7d1f literals, my reads)

`src/constants.ts` values against the literals they replaced:
`IMMUTABLE_CACHE_SECONDS`/`HSTS_MAX_AGE_SECONDS` 31536000 (old index
77/96/127, 187/204); `API_CACHE_TTL_SECONDS` 60 /
`API_S_MAXAGE_SECONDS` 300 / `API_STALE_WHILE_REVALIDATE_SECONDS` 600
(old 231); `INCOMPLETE_CACHE_TTL_MS` 60000 (old 306, old instruments);
`ONE_HOUR_MS` 3600000, `SIX_HOURS_MS` 6×, `DAY_MS` 86400000 (old
`3*3600000`, `21600000` sites in current-model, `86400000` in outlook/
instruments/satellite/snapshots diffs); `BDT_OFFSET_SECONDS` 21600 and
`BDT_OFFSET_MS` 21600000 (old current-model `21600`/`21600000`);
`MAX_CURRENT_AGE_MS` 3h, `MAX_CURRENT_FUTURE_MS` 15×60000 (old
current-model); `RATE_LIMIT_CONFIG` {600, 60, "dhaka-api"} (old index
136–137; wrangler `[[ratelimits]]` still 600/60). Consuming-site diffs
(`current-model.ts`, `instruments.ts`, `outlook.ts`, `snapshots.ts`,
`solar-resource.ts`, `satellite.ts`) are name-for-literal swaps only.
Guard gap (non-design): `scripts/test-constants.mjs` scans top-level
`src/*.ts` only — literals reintroduced under `src/routes/*.ts` would not
fail it (my grep finds none there today), and the 60000/21600 checks cover
only `index.ts`/`instruments.ts`/`current-model.ts`.

## Public changes (my verification)

- `public/app.js`: `BST_OFFSET_HOURS = 6` (`:582`),
  `BST_OFFSET_MS = BST_OFFSET_HOURS * 3600000` (`:583`), used at `:591`
  and `:594`;
  the two uses (`now.getTime() + BST_OFFSET_MS`, `hh - BST_OFFSET_HOURS`)
  replace `+ 6 * 3600000` and `hh - 6` — arithmetic identical
  (21600000 ms, hour shift 6). Plus the stamp line. No other change.
- `public/research.html:559–560` verified by me: EN prose and `data-en`
  read "Thirty-five test suites"; `data-bn` reads পঁয়ত্রিশটি. My count of
  the `package.json` test chain (`split('&&')`) is exactly 35, matching
  README's updated prose. `padding-left:20px` exists at `:195` and `:367`
  in both 96c7d1f and HEAD (unchanged); the section-09 `<ul>` at :558 is
  bare in both. The 1,337-layer claim on the same lines is unchanged and
  my run of `test-catalogue-drift` passes (below).

## Test-harness changes (diffs read by me)

`test-api-truthfulness.mjs`: worker source is now the union of
index/http/upstream/gibs/geo + `routes/*.ts`, regexes updated to constant
names; the loader gained dir-aware `resolveRel` (handles `../` from
routes). `test-data-behavior.mjs` and `test-security-headers.mjs`: same
dir-aware loader, no assertion change. `test-instruments-behavior.mjs` /
`test-outlook-behavior.mjs`: loaders rebuilt with a fresh module map per
`load()` (cold-cache semantics preserved) but simple `./` stripping —
sufficient because instruments/outlook/constants are all top-level.
`test-environment-contract.mjs`: registry slice now from `src/gibs.ts`,
retired-scan gains `gibs.ts`, codebase union gains gibs/geo/outlook and
the weather/environment routes, centre check now in `src/geo.ts`
(values 23.8103/90.4125 verified there vs old index). `test-walk-paper-contract.mjs`:
`BN_NUM` extended 33→35 (চৌত্রিশ, পঁয়ত্রিশ — matching research.html),
route count over the router+routes union (distinct paths), freshness
regexes follow `ONE_HOUR_MS`/`DAY_MS` names, cron regex reads
index+weather route where `15 * 60 * 1000` now lives (`weather.ts:16`,
old index 813). `test-buildings-manifest.mjs`: manifest checks repointed
to `src/routes/pmtile.ts`; note its no-second-literal check now covers
only that file, though my grep finds `1367232` only in
`src/buildings-manifest.ts` today. Honest qualification: union-style
checks (api-truthfulness, walk-paper routes, environment codebase) verify
presence *somewhere* in the union rather than in the original module —
location specificity is loosened by the split. Mitigation verified by me:
the behaviour suites load and execute the split worker
(dir-aware loader) and pass (below).

## Tests I ran (my own runs, this review)

Listed fast suites, each exit 0:
`node --import ./scripts/lib/ts-resolver.mjs scripts/test-constants.mjs` ✓;
`test-gibs-png.mjs` (same form) ✓ 19 fixture groups;
`node scripts/test-walk-paper-contract.mjs` ✓ 24 checks;
`node scripts/test-release-contract.mjs` ✓;
`node scripts/test-security-headers.mjs` ✓;
`test-buildings-manifest.mjs` (--import form) ✓ 1,367,232 footprints;
`test-catalogue-drift.mjs` (--import form) ✓ 1,337-layer fixture.
Additional loader suites I ran to verify the harness changes: exit 0 —
`test-data-behavior.mjs`, `test-instruments-behavior.mjs`,
`test-outlook-behavior.mjs`, `test-api-truthfulness.mjs`.
Not run by me: full `npm test` (author-run per constraint), browser gates,
`npm run typecheck`, `test-environment-contract.mjs`.

## Per-check basis

CSS/layout surfaces are byte-identical to the 96c7d1f reviewed trees
(no CSS in diff; public diff classified above), so prior reviews
(`release-review-2026-12-15-range.md`, `release-review-2026-12-15.md`,
2026-12-13 captures) carry, supplemented by my greps below.

- **viewportUnits** (reviewed): re-grepped `style.css:174–175`
  (`100vh` fallback then `100dvh`); style.css absent from diff.
- **safeArea** (reviewed): re-grepped — no `viewport-fit=cover` in
  index/research; `env(safe-area-inset-bottom)` at `dhaka-design.css:676`,
  CSS untouched. Physical cutouts unverified, as before.
- **shortRouteVoid** (not-applicable): my grep counts 0 `<footer>` in
  index/research; no layout/routing surface change (route split preserves
  pathnames, verified above).
- **cardLeftDrift** (not-applicable): no CSS or structure change; opening
  map-with-edge-instruments composition unchanged.
- **primaryCtas** (reviewed): forecast.js absent from diff, CSS absent;
  app.js change is arithmetic-identical BST derivation with no control
  change. No competing primary added.
- **spacingAndAlignment** (reviewed): zero CSS changed, so the 96c7d1f
  `margin:0` SP-18 fix at `dhaka-design.css:377` and the 4px scale carry
  byte-for-byte; research `padding-left:20px` (:195, :367) unchanged from
  96c7d1f; no new spacing token entered.
- **paletteAndTypography** (reviewed): no colour/font declaration in diff.
- **signatureAndTemplate** (reviewed): no section/order change; public
  diff is stamps + BST const + one numeral word.
- **motionAndHierarchy** (reviewed): re-grepped reduced-motion at
  `app.js:1538,2241`, `walk.js:100` (app.js lines shifted +5 by the BST
  block); no transition/animation declaration changed (no CSS diff);
  BST block is static arithmetic.
- **sourceTruthAndContent** (reviewed): research.html:559–560 verified
  (Thirty-five / পঁয়ত্রিশটি, 1,337 layers); my chain count = 35 suites;
  constants and env defaults verified above, with the currency-fallback
  caveat recorded (backend resilience, no design pattern fits).
- **loadingEmptyErrorPartialOverflow** (reviewed): client state code
  unchanged (forecast/walk absent from diff); backend refusal contracts
  preserved at dispatch/defaults level and exercised by the behaviour
  suites I ran. Handler bodies were spot-compared (watch, wind/fires,
  pmtile) rather than line-diffed in full — see Not verified.
- **civicJourneys** (reviewed): journey code unchanged; backend routes
  feeding journeys verified at dispatch level above. I drove no browser;
  Dec-13 captures cover unchanged code. Participant field evidence
  remains unavailable.
- **bilingualLandmarksAndWalk** (reviewed): BN numeral re-verified at
  research.html:559; walk-paper suite (which now parses 35 in both
  languages) passes in my run; glyph/walk code absent from diff.

## Findings

None recorded in `design/release-review.json`. Basis: no personally
verified defect with a valid slop-pattern id exists in this delta — the
only changed surface text (research numeral) is correct in EN and BN
against the counted 35-suite chain, and all CSS/layout is byte-identical
to the reviewed trees. Three non-design observations are recorded above
instead of as findings, because the findings schema admits only catalogue
pattern ids: (1) deployed `CURRENCY_API_BASE` collapses the FX fallback
to one URL; (2) `test-constants` does not scan `src/routes/*.ts`;
(3) `wrangler.toml` CSP pointer still names `src/index.ts` instead of
`src/http.ts`. Each is verifiable in the tree my note cites; none changes
a rendered surface.

## Not verified

- Full `npm test` chain, `npm run typecheck`, browser/MSH gates and
  `test-environment-contract.mjs` — author-run or heavier lanes, not run
  by me per constraint.
- Handler-body fidelity beyond dispatch order, pathname set, env
  defaults, constants and the watch self-fetch: route bodies moved
  wholesale; I spot-compared watch, wind/fires and pmtile blocks against
  96c7d1f and relied on the suites I ran for the rest.
- Rendered frames at HEAD: I ran no browser. Design-surface identity
  rests on the byte-level diff classification above.
- Physical safe-area cutouts, real-device rendering, participant field
  testing — unchanged open items from prior reviews.
- Whether the currency single-URL deployment is intended.
  (Closed by the addendum below: 7611e7d restores the fallback.)

## Addendum — re-binding to 7611e7d (same reviewer, later on 2026-12-15)

HEAD is now `7611e7d393550bd0c28d93a064f990c21c38c37f`. Trees recomputed by
me: public `adde9f058e0b7676d87d0821c86fd5e68fdfce87` (unchanged),
src `7d94f1ec492bb5e69f7026966246c4f382ba5874`. The commit also contains
this review's first-pass files (`design/release-review.json`, this note);
those paths do not affect either tree. `git diff 52a7ecf..HEAD -- public/`
is empty, confirming no public change. Delta verified item by item:

1. **FX fallback (`src/instruments.ts:61`)** — read by me in context:
   `for (const url of env.CURRENCY_API_BASE ? [`${…}/v1/currencies/usd.json`, ...FX_URLS] : FX_URLS)`
   with the loop body (`:62–67`) returning on first success and recording
   `reasonCode` on failure before trying the next URL. `FX_URLS` (`:30`)
   is the original [jsDelivr, pages.dev] pair. With the var set as in
   `wrangler.toml [vars]` (`CURRENCY_API_BASE=https://latest.currency-api.pages.dev`,
   `:46`) the sequence is now [pages.dev custom, jsDelivr mirror,
   pages.dev mirror]; with it unset the loop iterates `FX_URLS` alone —
   the original two mirrors, no behaviour change. Observation #1 is
   closed; `sourceTruthAndContent` and `loadingEmptyErrorPartialOverflow`
   observations in `design/release-review.json` updated to record this,
   dispositions unchanged.
2. **Recursive constants scan (`scripts/test-constants.mjs:32–46`)** —
   the walker recurses via `withFileTypes` directory entries, builds
   slash-joined relative paths (`routes/weather.ts`, …), excludes only
   `constants.ts`, and applies the `[31536000, 86400000, 3600000]` literal
   check to every collected file, routes included. (The narrower 60000 /
   21600 checks remain scoped to `index.ts`/`instruments.ts` /
   `current-model.ts`, as before.) My run:
   `node --import ./scripts/lib/ts-resolver.mjs scripts/test-constants.mjs`
   — PASS, exit 0. Falsifier, in a temp copy outside the repo (tree
   untouched, copy removed after): planting
   `export const planted = 31536000;` in a copied `src/routes/planted.ts`
   makes the suite fail with
   `routes/planted.ts reintroduces the literal 31536000`, exit 1 —
   routes coverage is real, not just recursive in name. Observation #2
   is closed.
3. **Wrangler CSP pointer (`wrangler.toml:37`)** — now reads
   "adding it to the CSP connect-src list in src/http.ts
   (SECURITY_HEADERS)", matching where `SECURITY_HEADERS` lives.
   Observation #3 is closed.

All other checks carry from the first pass unchanged: no CSS, layout or
public file changed between 52a7ecf and 7611e7d, and the only src change
is the one instruments line. Findings remain `[]`.
