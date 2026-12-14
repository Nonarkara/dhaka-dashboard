# Independent release review verification · 14 December 2026

Reviewer: opencode independent subagent reviewer (did not author commit
b505b73). Candidate: HEAD `b505b731a269d4cc936166be1b92e63ca9a82ea1`.
Tree hashes computed with `git rev-parse HEAD:public HEAD:src`:
public `5f9a7b39d84c5d457b201d888710bd8370f9958a`,
src `f1b9d9ca8a501118d2976c51162c3142275086b5`.

## What actually changed since the reviewed candidate

The previous `design/release-review.json` was bound to public tree
`3bdaad38…` / src `606f9ac2…`, the trees of commit `189ab22` (verified by
scanning `git rev-list` for a matching public tree). Diffs from that
candidate to HEAD:

- `189ab22..594e361` (public): build-tag stamps only — `?v=` query values in
  `public/index.html` and `public/parliament-reference.html`,
  `ATLAS_BUILD_TAG` in `public/app.js`, `src/build-id.ts`, 3 lines in
  `public/research.html`. No CSS, layout, or logic changes.
- `594e361..b505b73` (public/src): `public/research.html` suite-count
  numeral only (EN "Thirty-one"→"Thirty-two", BN "একত্রিশটি"→"বত্রিশটি",
  lines 559–560); `src/buildings-manifest.ts` (new) and additive
  `count`/`heightSources`/`footprintSources` fields in `/api/atlas/buildings`
  (`src/index.ts`).
- `public/style.css`, `public/dhaka-design.css`, `public/walk.js`,
  `public/i18n.js`, `public/translations.js`: byte-identical between
  `189ab22` and HEAD (`git diff --stat` empty).

Therefore the 13 December 2026 screenshots and measurements in
`dhaka-ship-audit-2026-12-13/` remain valid evidence for every atlas
surface this commit did not touch. Each check observation in
`design/release-review.json` states where it relies on them.

## Commands run and outcomes (this review, 14 Dec 2026)

- `node scripts/test-walk-paper-contract.mjs` — PASS, exit 0:
  "24 checks passed — camera ownership, stated limits, bilingual
  itinerary, bilingual paper, flat diagram geometry and code-derived
  counts". This exercises the changed EN/BN numeral in `research.html`
  against code-derived counts.
- `node scripts/test-release-contract.mjs` — PASS, exit 0:
  "Wrangler and package contracts satisfied."
- `git show b505b73` and `git diff 594e361..b505b73 -- public src` —
  inspected in full; only the numeral and additive manifest fields above.
- `git rev-parse HEAD HEAD:public HEAD:src` — hashes above.
- Grep of current tree: `public/style.css:174-175` keeps `100vh` fallback
  then `100dvh`; `public/dhaka-design.css:674` reserves
  `max(8px, env(safe-area-inset-bottom))`; `public/index.html:5` fitted
  viewport meta; zero `<footer>` in `index.html`/`research.html`;
  Barlow Semi Condensed + Hind Siliguri `@font-face` at
  `public/style.css:1-5`; `prefers-reduced-motion` handling at
  `public/app.js:1533`, `public/app.js:2236`, `public/walk.js:100`.
- Parsed `src/buildings-manifest.ts` against
  `docs/evidence/buildings-bake-2026-11-26/stats.json`: count 1,367,232,
  bbox and release equal; height distribution
  (662 / 29,383 / 933,082 / 259,202 / 144,903) and footprint sources
  (80,791 / 246,985 / 1,039,456) each sum to exactly 1,367,232;
  `src/index.ts` references `BUILDINGS_MANIFEST.count/.height/.source/.bbox`
  and contains no second literal `1367232`. `package.json` test chain
  splits into exactly 32 segments, matching the new numeral.
- Parsed `.wrangler/releases/20261214T133741Z-88325/design-preflight/slop-runtime.json`
  (its `sourceCommit` is `b505b73…`): confirms the SP-18 spacing advisory,
  severity S2, selector `html`, off-scale values 1/3/5/6/7px (e.g.
  `a.atlas-skip` padding 6px, `header.atlas-header` rowGap 5px,
  `select#atlas-lens` paddingLeft 7px). Recorded as the single finding in
  the review. No S0/S1 finding was personally verified.

## Not re-derived or unverified

No browser was driven in this review. Rendered atlas evidence is carried
from the 13 December independent review for surfaces proven unchanged
above. Physical Android rendering, device safe-area cutouts, and
local-participant field evidence remain unverified, as stated there.
The new `docs/evidence/release-review-2026-12-14.md` reference inside
`design/release-review.json` exists in the working tree written alongside
the review; it becomes a HEAD-tree path once both files are committed
together (public/src trees are unaffected by these docs/design files).
