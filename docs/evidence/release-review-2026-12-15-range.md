# Independent design review — candidate 96c7d1f, range-margin delta (2026-12-15)

Reviewer: opencode independent subagent reviewer (Muse Ember 1.1 Free). I did
not write commits d9a930d, d2d6e66 or 96c7d1f. Files changed by this review are
only `design/release-review.json` and this note. No commit, push or deploy.

Candidate HEAD: `96c7d1fefe72694454604ca804019a3873e7eff0`
Trees: public `4967319fcfcf24c10acdb7edb92b82687bd926f9`,
src `4a8a6fbbb2ff1764b139a73604cb795cdde7d72f` (computed by me, see below).
Previously reviewed trees at b3024ca: public
`fe26d9aeb56dc709469b896863c8382f6c5ee9ae`, src
`a163ef390c4a1bbc966ab8775d0c27fbaa53b72a`.

## Delta establishment (my own git inspection)

- `git rev-parse b3024ca:public b3024ca:src HEAD:public HEAD:src` confirms the
  four tree hashes above.
- `git diff b3024ca..HEAD --stat`: 9 files — `design/release-review.json`
  (the fbbf5b7 review), `docs/evidence/release-review-2026-12-15.md`,
  `public/app.js`, `public/dhaka-design.css`, `public/index.html`,
  `public/parliament-reference.html`, `public/research.html`,
  `scripts/lib/slop-measure.mjs`, `src/build-id.ts`.
- Per-commit: fbbf5b7 = previous review + evidence note + a comment-only
  correction in `scripts/lib/slop-measure.mjs` (9 lines, no code change:
  the auto-margin instrument-limit wording); d9a930d = one prose line in the
  evidence note; d2d6e66 = build stamps; 96c7d1f = the one margin line.
- Classification proof: filtering `git diff b3024ca..HEAD -U0 -- public src`
  to lines that do not contain a `dhaka-atlas-20261215-…` stamp string and do
  not contain `margin:0` leaves exactly one line — the removed pre-fix
  `.forecast-player input[type="range"]` rule. Every other changed public/src
  line is a build-stamp value: `?v=` queries in index.html (14 refs),
  parliament-reference.html (4 refs) and research.html (3 refs — an additional
  stamp site beyond the brief's list, same stamp, query values only),
  `ATLAS_BUILD_TAG` at public/app.js:7, and `BUILD_ID` at src/build-id.ts:1.
  The src/ change is that single stamp string; `ATLAS_VERSION` is untouched.
- Targeted diffs read in full: public/dhaka-design.css (one line),
  public/app.js (one line), public/index.html, public/parliament-reference.html,
  public/research.html, src/build-id.ts.

## Production report parse (my own run over the JSON)

File: `.wrangler/releases/20261215T031949Z-15673/slop-runtime/slop-runtime.json`
(build `dhaka-atlas-20261215-1797304905-d9a930d`, sourceCommit d9a930d —
i.e. the pre-margin-fix deployed build; basis production, 74 cases).

- 74/74 cases `ready`. `overflowX` 0 in all 74.
- `distinctSpacing`: exactly `[4px, 8px, 12px, 24px]` in 70 cases; the same
  set plus `2px` in exactly 4 cases.
- `spacingDetails` is non-empty in exactly those 4 cases — 1440px, EN and BN,
  air and rivers lenses — and in each, the only entries are the four sides of
  one node: `input#forecast-range` marginTop/Right/Bottom/Left = `2px`.
- Top-level findings: exactly 4, all SP-18 / S2, `offScale: ["2px"]`, selectors
  `input#forecast-range` (same four cases).
- Conclusion from my parse: the UA 2px margin on `#forecast-range` was the
  ONLY off-scale spacing value in all 74 production cases. No other value,
  node or case participates.

## The margin fix in context (my own reading)

- Rule now at public/dhaka-design.css:377:
  `.forecast-player input[type="range"] { flex:1; min-width:48px; margin:0;
  accent-color:var(--accent); }` — the only change in 96c7d1f.
- Controls row (dhaka-design.css:376): `.forecast-controls { display:flex;
  flex-wrap:wrap; gap:8px; align-items:center; }`. DOM (public/forecast.js:
  129–133, unchanged): Play button, `input#forecast-range`, Locate button
  inside that row. Zeroing the range margin frees 4px of horizontal space in
  the row and removes 4px of vertical outer size (2px top + 2px bottom);
  flex sizing, wrap, gap and alignment are untouched, so the row cannot
  break — it can only gain room.
- AX-02 targets are height rules elsewhere and are unaffected by margin
  (margin sits outside the border box and does not reduce a min-height):
  `.forecast-player input[type="range"] { min-height:24px; }` at
  dhaka-design.css:623, summary `min-height:32px` at :624, buttons
  `min-height:26px` at :378 (36px in the wider-media rule at :498). None of
  these lines changed.
- Narrow layouts: ≤600px rules (:393 player padding/bottom; :724–732 closed
  disclosure width/padding) and the ≤360px closed-disclosure rule (:733–735)
  set no margin on the range input; the player also carries a max-height +
  overflow:auto guard (:719–723). The ≤600 forecast disclose default in
  forecast.js:122 is unchanged code.
- Cascade: my grep over all public CSS finds exactly one margin declaration
  matching a range input — the new line itself. The only generic `input`
  rule (style.css:125) sets font-family only. An author-origin normal
  declaration beats the UA stylesheet's range margins regardless of
  specificity, and at (class, attribute, element) specificity it also beats
  any author element-level rule; no later rule reintroduces a margin. The
  author's computed-margin probe (0px) is consistent with this; I did not
  re-run a browser (see Not verified).
- Static lane, my run: `node scripts/test-design-slop.mjs` — PASS, 4 checks,
  0 blocking, 0 unrecorded; the 2 ST-01 lines it lists are pre-existing
  recorded scale-colour items, unchanged by this delta and outside the
  previous review's evidence too. No SP-18 line appears.

## Per-check basis

Surfaces with no public/src change beyond stamps get their basis from the
b3024ca independent review (`docs/evidence/release-review-2026-12-15.md`,
committed at fbbf5b7) plus the 2026-12-13 captures — valid because I verified
above that those files are byte-identical to the reviewed trees except stamp
query strings. Where I re-grepped the current tree myself, I say so.

- **viewportUnits** (reviewed): style.css:174–175 `100vh` fallback then
  `100dvh` — re-grepped by me; style.css is not in the b3024ca..HEAD diff.
- **safeArea** (reviewed): re-grepped by me — no `viewport-fit=cover` at
  index.html:5 / research.html:5; `max(8px, env(safe-area-inset-bottom))`
  at dhaka-design.css:676 unchanged (only :377 changed). Physical cutouts
  remain unverified, as before.
- **shortRouteVoid** (not-applicable): my grep counts 0 `<footer>` elements
  in index.html and research.html; no routing change (src diff is the
  BUILD_ID stamp only).
- **cardLeftDrift** (not-applicable): no card row created by stamps or the
  margin line; opening structure unchanged since the reviewed trees.
- **primaryCtas** (reviewed): forecast.js byte-unchanged; the range input
  keeps `flex:1; min-width:48px` and its 24px min-height (:623) — margin:0
  cannot shrink the target, per the context section above.
- **spacingAndAlignment** (reviewed): the delta check. My production-report
  parse isolates the sole off-scale source; the fix zeroes all four UA
  margins at :377; classification proof shows no other spacing change.
- **paletteAndTypography** (reviewed): no colour, font-family or font-size
  line in the delta (classification proof); the margin line carries none.
- **signatureAndTemplate** (reviewed): no section, ordering or structure
  change in the delta; map-edge instrument composition unchanged.
- **motionAndHierarchy** (reviewed): re-grepped by me — reduced-motion
  handling at app.js:1533, app.js:2236, walk.js:100; app.js changed only at
  observed line 7 (stamp), walk.js/forecast.js not in the diff; the margin
  change is static layout, no transition/animation line touched.
- **sourceTruthAndContent** (reviewed): re-verified by me at
  research.html:559–560 (Thirty-three / তেত্রিশটি, including the BN
  numeral inside data-bn); package.json and the catalogue are not in the
  delta, so the previous review's 33-suite / 1,337-layer basis carries;
  src/ changed only in the BUILD_ID stamp string.
- **loadingEmptyErrorPartialOverflow** (reviewed): state code unchanged;
  the margin change can only shrink the forecast controls row by ≤4px
  inside a max-height + overflow:auto player (:719–723), so it introduces
  no clipping/collapse mechanism; refusal behaviour basis carries from the
  previous candidate evidence.
- **civicJourneys** (reviewed): journey code unchanged; my parse shows the
  pre-fix production matrix at 74/74 cases ready including air/rivers, and
  the fix is confined to the range margin analysed above. I drove no
  browser; Dec-13 journey captures cover the unchanged code.
- **bilingualLandmarksAndWalk** (reviewed): BN numeral re-verified at
  research.html:559; the off-scale production cases included BN air/rivers
  at 1440px, and the fix selector has no lang qualifier, so it applies
  identically in EN and BN; glyph/walk code not in the diff.

## Findings

None recorded. Basis: the only defect in the evidence — SP-18 (S2) off-scale
`2px` on `input#forecast-range`, 4 production cases — is removed by a rule
whose cascade win over the UA stylesheet I verified statically (sole margin
declaration for the selector in all public CSS; author origin beats UA).
No other personally verified defect with a valid pattern id exists in this
delta.

## Not verified

- Post-fix rendered frames: I ran no browser. The computed `marginTop = 0`
  probe is the author's; my conclusion rests on the static cascade proof
  above plus the classification proof that nothing else changed.
- `npm test` — not run, per the review constraint (author-run).
- Physical safe-area cutouts, real-device rendering, participant field
  testing — unchanged open items from the previous review.
- `public/research.html` head-`<style>` spacing (pre-existing, noted in the
  previous review) and the parliament-reference page's runtime geometry:
  both untouched by this delta except stamp queries; still unmeasured by
  the runtime lane.
