# Independent design review — candidate b3024ca (2026-12-15)

Reviewer: opencode independent subagent reviewer (Muse Ember 1.1 Free). I did not
write commit b3024ca. Changed files in this review are only
`design/release-review.json` and this note. No commit, push or deploy was made.

## What I ran and checked

Commands I executed myself (read-only plus the three permitted test scripts):

- `git diff 5d94b3a..b3024ca --stat` and `git show b3024ca` — 10 files:
  README, SATELLITE-CATALOGUE, package.json, dashboard.js, dhaka-design.css,
  research.html, style.css, slop-measure.mjs, test-catalogue-drift.mjs (new),
  test-walk-paper-contract.mjs. `public/app.js`, `public/walk.js`, `public/forecast.js`
  and all of `src/` are unchanged by this commit (empty diff).
- `node scripts/test-design-slop-runtime.mjs` — PASS: 29 rules fired on planted
  defects, controls silent. SP-18 fires on entropy (S1) and on a planted off-scale
  value (S2) in the judge; a clean on-scale frame stays silent.
- `node scripts/test-walk-paper-contract.mjs` — PASS: 24 checks (camera ownership,
  bilingual itinerary and paper, code-derived counts).
- `node scripts/test-release-contract.mjs` — PASS: Wrangler and package contracts.
- Read `.wrangler/msh-geometry-db8Br7/design-preflight/slop-runtime.json` and the
  matching `normal/` + `enlarged/` geometry records, and parsed them directly.
  I did **not** re-run full `npm test`, `test:browser` or the mutation gates; the
  author-run results (33/33 suites, browser gate PASS, `test:mutation:slop:runtime`
  PASS) are cited as author evidence, not mine.

### Preflight numbers I parsed (db8Br7 report)

- Findings: **0**. Coverage: 30 declared, 25 measured, 5 unavailable (the five
  properties this review dispositions by hand). Score `incomplete` pending this
  review, 0 proven deductions on every axis.
- Cases: 14 (7 viewports × EN/BN). `distinctSpacing` in **every** case is exactly
  `[4px, 8px, 12px, 24px]`; `spacingDetails` (off-scale px values) is empty in
  every case. OverflowX 0 in all cases; viewportHeights 1; mapShare range
  0.641–0.929 (BN minimum also 0.641, so no BN-only map loss).
- Painted-token defaults: 0 in all 14 cases. Foreign font families: none.
  Font census per case: one family (Barlow Semi Condensed EN / Hind Siliguri BN),
  three sizes (11px, 13px, 24px). Glass surfaces 0; non-circle radii none.
  Non-vendor small targets / blowouts / occluded / unreachable / orphan rows: 0
  (the raw rows are all MapLibre vendor chrome, which the judge excludes).
- Tasks: 70/70 `ready` (7 tasks × 5 viewports × EN/BN), including sun scrubber,
  walk next/prev, people cell/close and forecast range + source links reachable.
  Air/rivers forecast panel height max 275.7px in expanded states; falsifiers
  `blockedLensTransition`, `expandedForecast`, `clippedWalkStop` all true.
- Stress battery: all 10 states (EN/BN × long-string, enlarged-text,
  missing-media, empty-list, large-list) overflowX 0, clipped [], collapsed [].
- Refusals: EN and BN both `unavailable` with reason visible, panel stays
  present (122px vs 43px available), retry reachable, recovery witness `ready`.
- Sweeps: no offenders in EN or BN. Same-origin HTTP failures: 0. Landmark
  labels: 6 cases (city/heritage × EN/BN transitions), ink pixels present in all.
- Scroll: page does not scroll (not-applicable, as recorded); collage dialog
  scrolls monotonically and untrapped in both languages.

Provenance caveat, stated plainly: the report's `sourceCommit` field reads
`5d94b3a` (the parent) and its build id carries the ec8ca75 stamp, because the
run started 2026-12-15T02:45Z, about 20 minutes before the commit was made.
The measured content was the working tree that became b3024ca — the sibling run
directories show the iteration (6 findings → 2 → 2 → 0) and the geometry matches
the new values (enlarged BN 320px watch 247px, see below). I treat the numbers
as candidate evidence on that basis, not as a post-commit rerun.

### MSH geometry I re-derived (db8Br7 normal + enlarged)

- Header height 41px at every normal width and language (budget ≤48px).
- Watch clearance above attribution: 4px at 320px, 8px elsewhere, normal and
  enlarged. Enlarged (200% text) watch heights: 204px EN / **247px BN at 320px**
  (budget 280px), 173px EN / 208px BN at 390px (budget 248px). This is the
  ≤580px `.atlas-watch-item { padding-block: 0 }` change doing its job.
- Map unobscured ratio (normal): 0.70–0.96 across widths/languages (≥0.60 law).

## Diff scrutiny (the spacing normalization itself)

- Hairline grids: `.atlas-lenses` gap 1px→0 with `border-right` on
  `button:not(:last-child)` (style.css:356–368); `.atlas-watch-grid` gap 1px→0
  with right/bottom 1px borders on items (style.css:446–452); `.people-key-body`
  gap 1px→0 with `border-bottom` on children except last
  (dhaka-design.css:518–520); `.collage-rail` gap 1px→0px with existing child
  bottom borders. The 1px hairline survives as a border, not a gap.
- Sun scrubber: `.atlas-sun-row input[type="range"] { margin: 0 }` added
  (style.css:816 area), removing the UA default off-scale margin. The forecast
  range already had `min-height:24px` and is measured reachable at 24px.
- Forecast player paddings go to the lower 4px neighbour where the old value
  sat between steps (base `6px 8px`→`4px 8px`; ≤600px `8px 10px`→`8px 12px`;
  closed-disclosure `padding-block` 6px→4px, and 3px→4px at ≤360px), matching
  the author note. Refusal geometry above shows the panel did not collapse.
- Static re-scan of my own: every px token used by a padding/margin/gap
  declaration (incl. logical properties) in style.css, dhaka-design.css and
  parliament-reference.css is a multiple of 4 (0, ±4, 8, 12, 16, 20, 24). The
  only non-plain token is `max(8px, env(safe-area-inset-bottom))`
  (dhaka-design.css:676), which computes to 8px wherever the inset is 0.
  Real inline styles are clean: index.html carries margin-top only (0/12px);
  dashboard.js margins/padding now 4px/8px; research.html's four style
  attributes are the two normalized lists (`margin:8px 0 0;padding-left:20px`).
  (Digit strings inside research.html *prose* are not style declarations.)
- No colour, font-family/size, transition or animation declaration changed:
  changed lines that mention them carry identical values, only spacing differs.

## The slop-measure auto-margin change — scrutiny and limits

The change reads the *specified* margin back from the cascade
(slop-measure.mjs:219–264) and skips left/right margins whose winning specified
value is `auto`, because computed auto margins are layout results (the reported
example: `.atlas-watch` centering computing 146px at 768px). I checked:

- **In this tree it hides nothing.** The only `auto` left/right margin
  declarations are six: `.atlas-instruments` (style.css:242, with a same-
  specificity `margin-left:0` media override later, which both cascade and
  collector resolve the same way), `.atlas-watch` `margin:0 auto`
  (style.css:441), `.atlas-watch-item strong` (style.css:491), `.reach-badge`
  (dhaka-design.css:457), `.atlas-header-nav` (dhaka-design.css:299) and
  `#language-toggle` (dhaka-design.css:574). No element pairs one of these with
  a competing non-auto margin of higher specificity, and my static scan above
  shows there is no authored off-scale margin anywhere for it to hide.
- **Shorthand expansion** (1–4 tokens, left taken from token 4 or the
  horizontal token) is correct for the forms used here; `calc(...)` tokens are
  kept whole by the tokenizer. Inline `margin-left:<px>` is not skipped
  (checked first, slop-measure.mjs:248). Logical `margin-inline-start/end`
  map through computed `direction` (lines 257–258); the one live case,
  BN `margin-inline-end:8px`, is on-scale either way. BN/EN are both LTR here.
- **Known limits (recorded, no live instance):** the collector resolves
  "last matching declaration in sheet order wins" and ignores specificity,
  `!important`, cascade layers and `@supports` conditions (treated via
  `matchMedia`, which can misjudge a supports-gated rule). The code comment's
  claim that a false negative "cannot hide" a value is therefore too strong
  as stated: a higher-specificity non-auto margin written *before* a
  lower-specificity `auto` rule (or an inline px margin on an auto-margined
  element) would be skipped. That failure direction needs a specificity
  inversion that does not occur in this tree (enumerated above). Failure in
  the other direction (flagging a computed auto) is a false positive, which
  is the safe side. The planted-value falsifiers still fire (my run of
  test-design-slop-runtime.mjs, SP-18 S1/S2; the author's browser mutation
  plants 24 inline padding values 1–24px and requires SP-18 — padding is
  never auto-skipped). No SP-18 finding is recorded for this candidate:
  the off-scale values are gone from the authored CSS (static scan) and from
  all 14 rendered frames (report), which is what SP-18 judges.

Out-of-lane caveat: the runtime lane measures the atlas page only.
`public/research.html`'s head `<style>` block still contains pre-existing
off-scale shorthand values (e.g. `padding:5px 7px`); this candidate touched
none of them except the two `padding-left:18px→20px` fixes. They predate the
candidate, were outside the previous SP-18 finding's evidence too, and are
recorded here as an unverified surface rather than a new finding.

## Per-check basis

- **viewportUnits** (reviewed): style.css:174–175 keeps the `100vh`→`100dvh`
  fallback pair (unchanged by this diff); candidate geometry header 41px and
  map heights at 320/390/1024/1440 in both languages. Dec 13 opening captures
  remain valid for the unchanged composition.
- **safeArea** (reviewed): neither HTML page uses `viewport-fit=cover`
  (index.html:5 / research.html:5 are plain device-width metas), so the SP-16
  trigger is absent; `env(safe-area-inset-bottom)` is used inside
  `max(8px, …)` at dhaka-design.css:676. Physical device cutouts unverified
  (headless evidence only), as in the Dec 13 review.
- **shortRouteVoid** (not-applicable): zero `<footer>` elements in index.html
  and research.html; routing/src unchanged by this candidate.
- **cardLeftDrift** (not-applicable): the opening is a map with edge
  instruments, no card row exists to drift; spacing edits created none.
- **primaryCtas** (reviewed): no code path changed (forecast.js/app.js
  untouched); candidate task boxes show every primary control reachable
  (forecast summary rows 32px, range 24px, walk step buttons present in
  70/70 ready tasks), and the Dec 13 walk captures show the single sequence.
- **spacingAndAlignment** (reviewed): see diff scrutiny + preflight numbers
  above. Distinct rendered spacing collapses to 4/8/12/24px in all 14 cases;
  walk/watch/forecast geometry budgets hold at normal and enlarged text.
- **paletteAndTypography** (reviewed): no colour or type declaration changed;
  painted defaults 0/14 cases, one family and three sizes per case in the
  candidate report; Dec 13 captures remain valid for this unchanged surface.
- **signatureAndTemplate** (reviewed): layout structure untouched (spacing
  values and gap→border conversions only); map unobscured ratio 0.70–0.96 in
  candidate geometry; Dec 13 opening/Pinnacle captures still show the Dhaka
  ruled-instrument signature, no template hero/KPI sequence added.
- **motionAndHierarchy** (reviewed): app.js/walk.js byte-unchanged by this
  candidate; reduced-motion handling verified at app.js:1533, app.js:2236,
  walk.js:100; no transition/animation line changed. Dec 13
  manual-interrupt observations remain valid.
- **sourceTruthAndContent** (reviewed): research.html:559–560 now states
  Thirty-three / তেত্রিশটি; package.json test chain has exactly 33 suites
  (counted); SATELLITE-CATALOGUE.md claims 1,337 layers twice (lines 48, 348)
  and the vendored fixture holds 1,337 layers (counted; its `layerCount`
  field agrees). test-walk-paper-contract and test-release-contract pass in
  my run. Atlas source-truth surfaces unchanged since Dec 13.
- **loadingEmptyErrorPartialOverflow** (reviewed): state code unchanged;
  candidate stress battery 10/10 clean, refusals honest in EN/BN with
  recovery, zero same-origin HTTP failures.
- **civicJourneys** (reviewed): 70/70 candidate tasks ready across lenses,
  languages and viewports (Pinnacle inspection, sun scrub, walk, people,
  economy, air, rivers). I drove no browser myself; Dec 13 bilingual journey
  captures cover the unchanged interaction code. No local-participant field
  evidence exists — still unverified, as before.
- **bilingualLandmarksAndWalk** (reviewed): BN numeral তেত্রিশটি in place;
  walk-paper contract (incl. BN paper checks) passes; candidate report shows
  BN mapShare minimum 0.641 = EN minimum (no BN-only geometry loss), landmark
  ink in all 6 cases, BN walk tasks ready and the enlarged BN 320px watch at
  247px within its 280px budget.

## Findings

None recorded. In particular no SP-18 finding: I verified the authored CSS
contains no off-scale spacing declaration, the candidate report's 14 frames
contain no off-scale spacing value (`spacingDetails` empty throughout), and
both SP-18 falsifiers (judge-level S1/S2, browser padding-entropy mutation)
still fire. The instrument limits documented above have no instance in this
tree.

## Not verified

- Full `npm test` (33 suites), `test:browser` and `test:mutation:slop:runtime`
  — author-run PASS, cited not re-run (permitted-scope constraint).
- The db8Br7 preflight ran on the pre-commit working tree (see provenance
  caveat); no post-commit rerun exists for me to check.
- Physical safe-area cutouts, real-device rendering, and participant field
  testing.
- `public/research.html` head-style spacing (above) and the
  parliament-reference page, neither of which the runtime lane measures.
