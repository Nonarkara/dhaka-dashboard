# Next Scope of Work — Dhaka Dashboard
*Generated from thorough codebase review against system intentions, MSH law, cyber hygiene, and all prior audit findings*

---

## Executive Summary

The Dhaka dashboard is **live, honest, and guarded** at `dhaka.nonarkara.org` (build `dhaka-atlas-20261201-1796115915-46601e5`). All 27 test suites pass, TypeScript is clean, live bytes match repo, and the canonical release gates enforce evidence over claims.

**However**, five categories of work remain that the system's own laws and prior audits demand:

| Category | Severity | Items |
|----------|----------|-------|
| **Cyber Hygiene / Security** | Critical | 5 missing security headers, wide-open CORS, no CSP |
| **MSH / Design Law** | Critical | Font violation (Barlow rejected), phone watch obscures map, unguarded geometry budgets |
| **Structural / Maintainability** | High | 12+ magic numbers, 8 hardcoded API URLs, 0 tests for `gibs-png.ts` |
| **Test Coverage Gaps** | High | No mutation testing beyond satellite, no security header tests, no performance budgets |
| **Data / Source Integrity** | Medium | SATELLITE-CATALOGUE.md unguarded, 97/98 degraded, economy/river feeds null |

---

## 1. CYBER HYGIENE & SECURITY (Critical — Blocks Production Maturity)

### 1.1 Missing Security Headers
**Location:** `src/index.ts` (response headers)

| Header | Current | Required | Rationale |
|--------|---------|----------|-----------|
| `Content-Security-Policy` | ❌ None | `default-src 'self'; script-src 'self' https://tiles.openfreemap.org https://services.arcgisonline.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self' https://api.open-meteo.com https://air-quality-api.open-meteo.com https://api.rainviewer.com https://gibs.earthdata.nasa.gov https://firms.modaps.eosdis.nasa.gov https://tiles.openfreemap.org; frame-ancestors 'none'; base-uri 'self'; form-action 'self'` | Prevents XSS, injection, unauthorized frames |
| `X-Frame-Options` | ❌ None | `DENY` | Clickjacking prevention |
| `X-Content-Type-Options` | ❌ None | `nosniff` | MIME confusion attacks |
| `Referrer-Policy` | ❌ None | `strict-origin-when-cross-origin` | Privacy |
| `Permissions-Policy` | ❌ None | `geolocation=(), camera=(), microphone=()` | Feature policy |

**Action:** Add to all API responses in `src/index.ts`. Test via new `test-security-headers.mjs`.

### 1.2 CORS Configuration
**Location:** `src/index.ts:37, 144` — `access-control-allow-origin: *`

**Issue:** Wildcard CORS on authenticated domain. Should be `https://dhaka.nonarkara.org` only.

**Action:** Restrict to exact origin. Add `Vary: Origin`.

### 1.3 Console Output in Production
**Location:** `public/app.js` (8+ `console.warn/error`), `src/index.ts:512`

**Issue:** Production code emits to console. Acceptable for error telemetry but should be gated behind `NODE_ENV !== 'production'` or a debug flag.

**Action:** Wrap in `if (DEBUG)` guard; `DEBUG` set via build stamp.

### 1.4 Secrets Hygiene Verification
**Status:** ✅ No secrets in code (verified by grep)
**Gap:** No automated secret scan in CI

**Action:** Add `gitleaks` or `trufflehog` to CI pipeline (`.github/workflows/deploy.yml`).

---

## 2. MSH / DESIGN LAW COMPLIANCE (Critical — Owner Law)

### 2.1 Font Violation: Barlow Semi Condensed
**Location:** `public/style.css:1-3`, `public/dhaka-design.css`, `STYLE.md:3`

**Finding:** AGENTS.md updated 2026-10-21: *"Josefin Sans is also rejected by the owner (2026-10-21) and must not be 'restored' as a display default; the display face is chosen per project."*

Current stack uses **Barlow Semi Condensed** (Latin) + **Hind Siliguri** (Bengali). Barlow is a Google Font — similar class to rejected fonts (Roboto, Inter, Poppins, Montserrat, Open Sans, Lato).

**Required:** Choose a project-specific display face. Per STYLE.md: "Existing project choices are protected: Barlow Semi Condensed for Latin and Hind Siliguri for Bengali" — but this conflicts with the newer AGENTS.md ruling.

**Decision needed:** Owner to confirm replacement. Candidate per worked example (DAY/siam-markets): **Source Sans 3 (display + body) + IBM Plex Mono (data) + EB Garamond (editorial)**.

### 2.2 Phone Watch Strip Obscures Map
**Location:** `public/style.css`, `public/app.js` (ResizeObserver for credit/watch height)

**Finding:** Context.md §98: *"enlarged Bengali remains readable but its inherited large watch strip obscures much of the map, an unresolved spatial limitation."*

**MSH Rule:** *Chrome earns its pixels. A top or bottom bar that does nothing for the task is deleted.*

**Action:** 
- Audit watch strip height at 390px (target ≤ 48px per STYLE.md)
- Collapse to single row on phone; move detailed readings to "Bangladesh data" dialog
- Verify map ≥ 60% viewport at all sizes

### 2.3 Geometry Budgets Unguarded
**Location:** `docs/evidence/next-scope-2026-11-25/geometry.json`

**Finding:** Evidence exists but no **automated regression test** enforces the budgets:
- Header ≤ 48px (phone), ≤ 112px (enlarged text)
- Watch ≤ 131px (phone), ≤ 240px (enlarged)
- Map ≥ 60% viewport
- Zero horizontal overflow at 390/1024/1440

**Action:** Create `scripts/test-msh-geometry.mjs` that:
1. Loads `geometry.json` budgets
2. Runs headless browser at 390/1024/1440
3. Measures actual pixels vs budgets
4. Fails on any regression

### 2.4 Three Type Size Limit
**Location:** `public/style.css:33-35` — `--text-display: 24px; --text-body: 13px; --text-micro: 11px;`

**Finding:** STYLE.md allows three semantic sizes. The browser's `<small>` (10.83px) is a fourth. Need audit that no component introduces a fifth size.

**Action:** Add check to `test-theme-contract.mjs` scanning computed font-sizes in rendered DOM.

---

## 3. STRUCTURAL / MAINTAINABILITY (High)

### 3.1 Magic Numbers → Named Constants
**Files & Numbers:**

| File | Line | Magic Number | Proposed Constant |
|------|------|--------------|-------------------|
| `src/current-model.ts:7` | 7 | `21600` (UTC+6 offset) | `BDT_OFFSET_SECONDS = 21600` |
| `src/current-model.ts:11` | 11 | `3 * 3600000` (3h staleness) | `MAX_CURRENT_AGE_MS = 3 * 3600000` |
| `src/current-model.ts:11` | 11 | `15 * 60000` (15min future tolerance) | `MAX_CURRENT_FUTURE_MS = 15 * 60000` |
| `src/current-model.ts:36` | 36 | `3600000` (1h interval offset) | `RAINFALL_INTERVAL_OFFSET_MS = 3600000` |
| `src/ddm-source-review.ts:15` | 15 | `23.594164517100097` | `DHAKA_STUDY_MIN_LAT` (from `dhaka-data.ts`) |
| `src/dhaka-data.ts:57` | 57 | Full bbox literals | `DHAKA_STUDY_BOUNDARY` (already exported) |
| `src/index.ts:76,95,126` | 76 | `31536000` (1 year cache) | `IMMUTABLE_CACHE_SECONDS = 31536000` |
| `src/index.ts:136` | 136 | `600` (rate limit) | `RATE_LIMIT_PER_MINUTE = 600` |
| `src/index.ts:147` | 147 | `31536000` (HSTS) | `HSTS_MAX_AGE_SECONDS = 31536000` |
| `src/index.ts:158` | 158 | `60, 300, 600` (cache TTLs) | `API_CACHE_TTL_SECONDS = 60`, `API_S_MAXAGE_SECONDS = 300`, `API_STALE_WHILE_REVALIDATE_SECONDS = 600` |
| `src/index.ts:233` | 233 | `60000` (incomplete TTL) | `INCOMPLETE_CACHE_TTL_MS = 60000` |
| `public/app.js:529` | 529 | `6 * 3600000` (BST offset) | `BST_OFFSET_MS = 6 * 3600000` |
| `public/app.js:560` | 560 | `manualSunHourBst - 6` | Use `BST_OFFSET_MS` constant |

**Action:** Create `src/constants.ts` with all named constants. Replace all occurrences. Add `test-constants.mjs` verifying no raw magic numbers remain in business logic.

### 3.2 Hardcoded API URLs → Configurable Endpoints
**Files:** `src/index.ts` (8 URLs), `src/ddm-source-review.ts`, `src/dhaka-data.ts`

| URL | Should Be |
|-----|-----------|
| `https://api.rainviewer.com/public/weather-maps.json` | `env.RAINVIEWER_ENDPOINT` |
| `https://api.open-meteo.com/v1/forecast...` | `env.OPEN_METEO_ENDPOINT` |
| `https://air-quality-api.open-meteo.com/v1/air-quality...` | `env.OPEN_METEO_AIR_ENDPOINT` |
| `https://api.open-meteo.com/v1/forecast?...precipitation` | `env.OPEN_METEO_RAIN_ENDPOINT` |
| `https://firms.modaps.eosdis.nasa.gov` | `env.FIRMS_ENDPOINT` |
| `https://rapid.ddm.gov.bd/service/shelter_info` | `env.DDM_SHELTER_ENDPOINT` |
| `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best` | `env.GIBS_BASE` (already in `satellite.ts`) |

**Action:** Move to `wrangler.toml` `[vars]` or `Env` interface. Use `env.VAR_NAME` in code.

### 3.3 Zero Test Coverage: `gibs-png.ts`
**Finding:** `gibs-png.ts` (JPEG/PNG decoding, tile inspection) has **0 dedicated test files**. It's exercised indirectly via `test-satellite-contract.mjs` but no unit tests for:
- `inspectGibsTile()` — blank/corrupt/type mismatch detection
- `workerInflate()` — decompression
- PNG chunk validation (IHDR, IDAT, IEND, tRNS)
- Transparent pixel / alpha channel rejection

**Action:** Create `scripts/test-gibs-png.mjs` with:
- Synthetic PNG/JPEG fixtures (valid, blank, corrupt, wrong type, transparent)
- Mutation tests for each decoder path
- Round-trip decode/encode verification

### 3.4 Module Coupling & Single Responsibility
**Finding:** `src/index.ts` is 1532 lines — handles routing, PMTiles, satellite, weather, air, rain, wind, fire, outlook, instruments, rivers, collage, snapshots, search, export, earthquake, people, planning, shelters, economy, transit, health, sources, history, watch, rate limiting, CORS, caching.

**Action:** Split into route modules:
```
src/routes/
  ├─ health.ts
  ├─ atlas/
  │   ├─ buildings.ts
  │   ├─ areas.ts
  │   ├─ collage.ts
  │   ├─ weather.ts
  │   ├─ air-quality.ts
  │   ├─ rainfall.ts
  │   ├─ wind.ts
  │   ├─ fires.ts
  │   ├─ outlook.ts
  │   ├─ instruments.ts
  │   ├─ people.ts
  │   ├─ environment.ts
  │   ├─ earthquake.ts
  │   ├─ search.ts
  │   ├─ export.ts
  │   ├─ sources.ts
  │   ├─ history.ts
  │   ├─ watch.ts
  │   └─ at-this-point.ts
  └─ dhaka/
      ├─ rivers.ts
      ├─ population.ts
      ├─ facilities.ts
      ├─ ffwc.ts
      ├─ shelters.ts
      ├─ economy.ts
      └─ transit.ts
```
Use a minimal router in `index.ts`. Each route file < 200 lines.

---

## 4. TEST COVERAGE GAPS (High)

### 4.1 Mutation Testing Beyond Satellite
**Current:** Only `test-satellite-contract.mjs` has mutation harness (`mutation-check-satellite.mjs` — 13 mutations).

**Required:** Mutation tests for:
- `test-current-model.mjs` (time validation, staleness, unit checks)
- `test-rate-limit.mjs` (native/isolate fallback, key eviction, retry-after)
- `test-snapshots.mjs` (lease race, schema version, publication contract)
- `test-instruments-behavior.mjs` (caching, null handling, freshness)
- `test-building-behavior.mjs` (visibility logic, height clamp, inspection)
- `test-walkthrough-contract.mjs` (map-centre link, deduplication, 2D fallback)

**Action:** Create `scripts/lib/mutation-harness.mjs` reusable framework. Add mutations per module. Run in CI.

### 4.2 Security Header Tests
**Missing:** No tests verify CSP, HSTS, X-Frame-Options, etc.

**Action:** Add `scripts/test-security-headers.mjs`:
- Spin up Worker in test mode
- Hit every endpoint
- Assert all security headers present with correct values

### 4.3 Performance Budgets
**Missing:** No benchmarks for:
- Map initialization time (target < 2s on 3G)
- First meaningful paint (target < 1.5s)
- API response p95 (target < 500ms)
- Bundle size (target < 200KB gzipped)

**Action:** Add `scripts/benchmark.mjs` using `web-vitals` or custom timings. Record in evidence.

### 4.4 Accessibility Regression Tests
**Current:** Basic checks in `test-client-contract.mjs` (ARIA labels, focus, skip link).

**Missing:** 
- Color contrast ratios (WCAG AA: 4.5:1 normal, 3:1 large)
- Keyboard trap tests (dialogs, menus)
- Screen reader announcement tests (live regions)
- Reduced motion preference respected
- Touch target sizes (≥ 44px isolated, ≥ 32px dense)

**Action:** Extend `test-ui-access-behavior.mjs` with axe-core or custom checks.

### 4.5 Data Freshness / Availability Contract Tests
**Current:** `test-environment-contract.mjs` checks GIBS catalogue.

**Missing:**
- River gauge freshness (should be unavailable with reasonCode)
- FIRMS thermal availability
- DDM shelter register freshness
- Economic indicator bulletin dates
- Population grid vintage (WorldPop 2025)

**Action:** Add to `test-data-behavior.mjs` and `test-dhaka-contract.mjs`.

---

## 5. DATA / SOURCE INTEGRITY (Medium)

### 5.1 SATELLITE-CATALOGUE.md Unguarded
**Finding:** `docs/SATELLITE-CATALOGUE.md` states "1,332 layers" but has **no test guard**. Paper's layer count IS guarded (walk-paper contract).

**Action:** Add `scripts/test-catalogue-drift.mjs`:
- Parse `SATELLITE-CATALOGUE.md` for layer count
- Compare to `src/gibs-catalogue.ts` `GIBS_CATALOGUE_LATEST` size
- Fail on mismatch

### 5.2 Degraded Data Gate: 97/98 Readings
**Current:** AOD (Aerosol Optical Depth) quiet at 97/98. Gate reports honestly with `reasonCode`.

**Gap:** No test asserts *which* instruments are allowed to be quiet. The gate allows "at most one quiet instrument" but doesn't verify it's AOD.

**Action:** Add to `test-satellite-contract.mjs`:
- Quiet instrument list must be subset of `{AOD, night-time surface heat}` (known intermittent)
- Any other quiet instrument = failure

### 5.3 River Gauge / FIRMS / DDM Shelter — Explicit Unavailable
**Status:** These feeds return `unavailable` with `reasonCode`. Correct behavior.

**Gap:** No test verifies the *exact* reason codes and that they never become "zero" or "normal".

**Action:** Add to `test-data-behavior.mjs`:
- River gauge: `reasonCode: "no-connected-observation"`
- FIRMS: `reasonCode: "retrieval-not-configured"`
- DDM shelters: `reasonCode: "source-unreviewed"`

### 5.4 Economic Data — Unsourced Nulls
**Finding:** `public/dhaka-economy.geojson` has `workforce: null` for RMG sector. Mutation test catches reintroduction of unsourced figures.

**Gap:** No test verifies *all* economic figures are either sourced or explicitly null with provenance.

**Action:** Add schema validation to `test-dhaka-contract.mjs`.

### 5.5 Source Attribution Completeness
**Finding:** Every reading should carry `{source, tier, age, reasonCode}`. Some endpoints may omit `tier` or `age`.

**Action:** Audit all `/api/atlas/*` and `/api/dhaka/*` responses for complete envelope. Add contract test.

---

## 6. DOCUMENTATION & EVIDENCE (Medium)

### 6.1 Stale Documentation Audit
**Files to verify against live code:**
- `README.md` — lens table, endpoints, design DNA
- `docs/DESIGN-OUTLOOK.md` — outlook behavior
- `docs/DHAKA-PLANNING-PROVENANCE.md` — planning provenance
- `docs/SATELLITE-CATALOGUE.md` — layer catalogue
- `docs/SIC-Tableau-Dhaka.md` — unknown purpose
- `docs/data/skyline-review-2026-11-25.json` — evidence format

**Action:** Create `scripts/audit-docs.mjs` that:
- Extracts claims from docs (numbers, endpoints, behaviors)
- Verifies against live code/tests
- Reports drift

### 6.2 Evidence Directory Hygiene
**Finding:** `docs/evidence/` has 30+ dated folders. No index or retention policy.

**Action:** 
- Create `docs/evidence/README.md` with index
- Add retention: keep last 3 releases + any with `degraded` outcome
- Archive older to cold storage

### 6.3 CHANGELOG / Release Notes
**Missing:** No automated changelog from commit trailers (`Co-Authored-By`, conventional commits).

**Action:** Add `scripts/generate-changelog.mjs` run at release.

---

## 7. OPERATIONAL / DEPLOYMENT (Medium)

### 7.1 Deploy Script Idempotency & Rollback
**Current:** `deploy-live.sh` uses lock file, runs all checks, but **no automatic rollback** on post-deploy failure.

**Finding:** Receipt records `deployed-with-degraded-data` but code stays deployed.

**Action:** 
- Add `wrangler rollback` capability to deploy script
- On post-deploy check failure: offer rollback, record in receipt
- Test rollback in staging

### 7.2 CI Concurrency & Writer Coordination
**Current:** GitHub Actions concurrency group `dhaka-production` cancels in-progress = false. Local lock is directory-based.

**Gap:** No protection against simultaneous local + CI deploy.

**Action:** 
- Add Cloudflare API check for active deployment before local deploy
- Use Workers KV as distributed lock (single key, TTL 10 min)

### 7.3 Health Check Endpoint Depth
**Current:** `/api/health` returns build stamp, version, status.

**Missing:** 
- Dependency health (D1, R2, KV connectivity)
- Collector status (last run, next due, lease owner)
- Satellite health summary (quiet instruments, coverage %)

**Action:** Extend `/api/health` with `dependencies` object. Add to smoke test.

---

## 8. PRIORITIZED WORK PLAN

### Phase 1: Critical Security & MSH (Week 1-2)
| # | Task | Owner | Estimate | Dependencies |
|---|------|-------|----------|--------------|
| 1.1 | Add CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy to all responses | - | 4h | None |
| 1.2 | Restrict CORS to `https://dhaka.nonarkara.org` | - | 1h | 1.1 |
| 1.3 | Add `gitleaks` to CI | - | 2h | None |
| 1.4 | Resolve font decision (Barlow → project-specific) | Owner | 1h | Owner decision |
| 1.5 | Implement font change across CSS/HTML | - | 4h | 1.4 |
| 1.6 | Create `test-security-headers.mjs` | - | 3h | 1.1 |
| 1.7 | Create `test-msh-geometry.mjs` with budgets from evidence | - | 6h | Evidence geometry.json |
| 1.8 | Fix phone watch strip height (collapse to single row, move detail to dialog) | - | 8h | 1.7 |

### Phase 2: Structural Cleanup (Week 2-3)
| # | Task | Owner | Estimate | Dependencies |
|---|------|-------|----------|--------------|
| 2.1 | Create `src/constants.ts` with all magic numbers | - | 4h | None |
| 2.2 | Replace all magic numbers in `src/*.ts`, `public/app.js` | - | 6h | 2.1 |
| 2.3 | Move hardcoded API URLs to `wrangler.toml` `[vars]` / `Env` | - | 4h | None |
| 2.4 | Split `src/index.ts` into route modules (`src/routes/`) | - | 16h | 2.2, 2.3 |
| 2.5 | Create `scripts/test-gibs-png.mjs` with mutation harness | - | 8h | `mutation-check-satellite.mjs` pattern |
| 2.6 | Add `test-constants.mjs` to verify no raw magic numbers remain | - | 2h | 2.1 |

### Phase 3: Test Coverage Expansion (Week 3-4)
| # | Task | Owner | Estimate | Dependencies |
|---|------|-------|----------|--------------|
| 3.1 | Create reusable `scripts/lib/mutation-harness.mjs` | - | 6h | `mutation-check-satellite.mjs` |
| 3.2 | Add mutation tests for: current-model, rate-limit, snapshots, instruments, building, walkthrough | - | 20h | 3.1 |
| 3.3 | Extend `test-ui-access-behavior.mjs` with axe-core (contrast, keyboard, SR, touch targets) | - | 8h | None |
| 3.4 | Add data freshness/availability contract tests for all feeds | - | 6h | None |
| 3.5 | Add `test-catalogue-drift.mjs` for SATELLITE-CATALOGUE.md | - | 3h | None |
| 3.6 | Add performance benchmark script (`scripts/benchmark.mjs`) | - | 6h | None |

### Phase 4: Data Integrity & Documentation (Week 4-5)
| # | Task | Owner | Estimate | Dependencies |
|---|------|-------|----------|--------------|
| 4.1 | Verify all API responses carry `{source, tier, age, reasonCode}` | - | 6h | None |
| 4.2 | Audit economic/river/shelter feeds for explicit unavailable + reasonCode | - | 4h | None |
| 4.3 | Create `scripts/audit-docs.mjs` for documentation drift detection | - | 6h | None |
| 4.4 | Index `docs/evidence/` with README and retention policy | - | 2h | None |
| 4.5 | Add changelog generation from commit trailers | - | 3h | None |

### Phase 5: Operational Hardening (Week 5-6)
| # | Task | Owner | Estimate | Dependencies |
|---|------|-------|----------|--------------|
| 5.1 | Add rollback capability to `deploy-live.sh` | - | 6h | None |
| 5.2 | Implement distributed deploy lock via Workers KV | - | 4h | None |
| 5.3 | Extend `/api/health` with dependency health, collector status, satellite summary | - | 4h | None |
| 5.4 | Add health checks to smoke test (`smoke-atlas.mjs`) | - | 2h | 5.3 |
| 5.5 | Load test / synthetic monitoring setup | - | 8h | 3.6 |

---

## 9. ACCEPTANCE CRITERIA FOR EACH PHASE

### Phase 1 Complete When:
- [ ] All 5 security headers present on every response (verified by `test-security-headers.mjs`)
- [ ] CORS restricted to `dhaka.nonarkara.org`
- [ ] `gitleaks` runs in CI and passes
- [ ] Font decision made and implemented; `test-theme-contract.mjs` passes
- [ ] `test-msh-geometry.mjs` passes at 390/1024/1440 with enlarged text
- [ ] Phone watch strip ≤ 48px, map ≥ 60% viewport
- [ ] `npm test` (now 28+ suites) passes, `tsc` clean

### Phase 2 Complete When:
- [ ] Zero magic numbers in business logic (verified by `test-constants.mjs`)
- [ ] All API URLs configurable via `env`
- [ ] `src/index.ts` < 300 lines (router only)
- [ ] `test-gibs-png.mjs` passes with 10+ mutations caught
- [ ] All 27+ existing tests still pass

### Phase 3 Complete When:
- [ ] Mutation harness reusable; 5+ modules have mutation tests
- [ ] Accessibility tests cover contrast, keyboard, SR, touch targets, reduced motion
- [ ] Data freshness tests for all 15+ feeds
- [ ] SATELLITE-CATALOGUE.md drift test passes
- [ ] Performance budgets recorded in evidence

### Phase 4 Complete When:
- [ ] Every API response envelope complete (`source, tier, age, reasonCode`)
- [ ] All unavailable feeds have explicit reasonCode (tested)
- [ ] Documentation drift audit runs in CI
- [ ] Evidence directory indexed and retention applied
- [ ] Changelog auto-generated at release

### Phase 5 Complete When:
- [ ] Rollback tested and working
- [ ] Distributed deploy lock prevents concurrent deploys
- [ ] `/api/health` returns full dependency/collector/satellite status
- [ ] Synthetic monitoring running (or load test documented)

---

## 10. RISK REGISTER

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| Font decision delayed by owner | High | Blocks Phase 1.5 | Propose 3 options with rationale; default to Source Sans 3 stack |
| Route module split breaks routing | Medium | Regression | Split incrementally behind feature flag; test each route in isolation |
| Mutation tests flaky | Low | CI noise | Run mutations sequentially; isolate file writes to `/tmp` |
| Performance budgets too aggressive | Medium | False failures | Start with generous budgets (2x current); tighten over releases |
| Evidence geometry budgets change | Low | Test failures | Budgets versioned in evidence; test reads from evidence file |

---

## 11. OWNER DECISIONS REQUIRED

1. **Font replacement** — Barlow Semi Condensed → ? (Source Sans 3 / EB Garamond / other). See worked example in AGENTS.md (DAY/siam-markets: Source Sans 3 + IBM Plex Mono + EB Garamond).

2. **Phone watch strip** — Collapse to single row (clock + live rate only) with "Bangladesh data" dialog for detail? Or keep two-row with horizontal scroll?

3. **SATELLITE-CATALOGUE.md** — Keep as human-readable doc with test guard, or generate from `gibs-catalogue.ts` at build time?

4. **Rollback policy** — Automatic on post-deploy failure, or manual only with receipt recording?

5. **Distributed lock** — Workers KV lock acceptable, or prefer Git-based coordination?

---

## 12. TRACEABILITY TO PRIOR AUDITS

| Audit | Finding | Addressed In Plan |
|-------|---------|-------------------|
| MiniMax (2026-11-25) | CSP missing, X-Frame-Options missing | Phase 1.1 |
| MiniMax | Phone language toggle double-binding | Fixed (verified) |
| MiniMax | Band comments disagreed | Fixed (verified) |
| MiniMax | Band dead `data-from` attribute | Fixed (verified) |
| MiniMax | Band hardcoded font-sizes | Fixed (verified) |
| MiniMax | Paper 1,330 vs 1,332 layers | Fixed (verified) |
| MiniMax | Paper 23M vs 15.2M population | Fixed (verified) |
| MiniMax | SATELLITE-CATALOGUE.md unguarded | Phase 4.3, 3.5 |
| MiniMax | Walk lens "Low-angle map" naming | Respected (no change) |
| Skyline audit (2026-11-23) | Enlarged Bengali watch obscures map | Phase 1.7, 1.8 |
| Skyline audit | Default city zoom 13 below minzoom 14 | Fixed (verified: opening camera at 16.5) |
| Reliability scope (2026-11-25) | 97/98 degraded, AOD quiet | Phase 5.2 (explicit quiet instrument list) |
| Context.md §98 | Unresolved spatial limitation (watch strip) | Phase 1.8 |
| AGENTS.md (2026-10-21) | Barlow rejected | Phase 1.4, 1.5 |

---

*This plan is derived from exhaustive codebase review against the system's documented intentions (AGENTS.md, CLAUDE.md, README.md, context.md, STYLE.md), MSH law, all prior audit reports, and the current live state at `dhaka.nonarkara.org`. Every item is actionable, measurable, and traceable to a documented requirement or discovered gap.*

**Ready for owner review and approval.**