# Dhaka Dashboard Context & Architecture Decisions

## Initial Architecture & Release · 27 October 2026

- **Domain**: `dhaka.nonarkara.org` (Zone: `nonarkara.org`, Account ID: `74ad6bf8dfaaccf82de6f0847f7d2d54`).
- **Stack**: Cloudflare Worker (`src/index.ts`) serving typed public API endpoints (`/api/atlas/*`, `/api/dhaka/*`) and static front-end assets from `public/`.
- **Core capabilities ported & expanded**:
  - Learned from Bangkok (BKKx), Ho Chi Minh City (HCMC), Jakarta (JKTx), and Kuala Lumpur (KLx).
  - Expanded beyond existing twins by introducing a **dedicated Macroeconomic and Industrial Engine** (`/api/dhaka/economy` and on-map economic cluster lens), capturing Bangladesh's $47B+ Ready-Made Garments (RMG) export economy, inward remittances, DSE stock index, CPI inflation, and EPZs (DEPZ Savar, Adamjee EPZ, Ashulia, Hemayetpur Leather City, Tejgaon, Kawran Bazar).
  - Full **Five Rivers Hydrological Ring** (`/api/dhaka/rivers`): Buriganga, Turag, Balu, Shitalakshya, Tongi Khal, and Dhaleshwari with 6 official BWDB gauge stations and surveyed danger levels (m MSL).
  - Multi-station **Air Quality & 72-Hour CAMS Timeline** (`/api/atlas/air-quality`): 7 strategic zones (Uttara, Mirpur, Gulshan, Farmgate, Motijheel, Sadarghat, Savar) with NASA FIRMS brick kiln active fire detections and 925 hPa smoke transport wind vectors.
  - Complete **MRT Line 6 (Metro Rail)** alignment and all 16 stations from Uttara North to Kamalapur, plus Dhaka Elevated Expressway.
  - 14 authored districts and 16 architectural/historic monuments (Lalbagh Fort, Ahsan Manzil, Louis Kahn Parliament, Curzon Hall, Tara Masjid, Armenian Church, Central Shaheed Minar).
  - 100% bilingual parity (Bengali বাংলা / English).
- **Design DNA**: Dieter Rams 0-radius geometry, Wada Sanzo Delta & Terracotta palette, mobile-first 390px viewport without horizontal overflow.

## Runtime audit · 28 October 2026

Browser inspection disproved the initial release claims: watch readings were constants; no building extrusion existed; phone header controls overflowed; the 72-hour chart rendered 48 bars. Eight source-presence contracts did not prove these behaviors.

The repair connects watch to city-center modeled air/weather, adds OSM/OpenFreeMap building extrusion at zoom 14+, keeps unavailable gauge/economic/FIRMS readings null, and makes surface-wind/precipitation/seismic failures explicit. Expired model cache is no longer passed off as current. Seven air locations remain a reference registry, not seven measured stations. Numeric economic/corridor claims were removed from public responses and map attributes until dated source evidence exists.

Phone header uses two rows; watch values wrap in bounded grid tracks; the map remains independent of evidence length. Geometry evidence and limitations are in docs/verification/README.md. Runtime regression tests supplement the original presence contracts; deployment now fails on API smoke failure or mismatched public bytes.

## Persistent 3D and Kahn complex · 28 October 2026

Mapped blocks persist in all lenses when 3D is selected. A self-hosted OSM Parliament-area snapshot preserves 4,076 building footprints, including National Parliament relation 18085267 with 14 courtyard rings. Heights are explicitly mapped/estimated (levels×3m or 6 m fallback), not architectural survey claims. Native and snapshot layers switch as whole layers only when the entire viewport fits safely inside loaded local coverage; no unsupported polygon-within masking or batched-ID deletion is used. See docs/verification/parliament/README.md for regeneration and evidence. `?area=parliament` opens the authored close view;2D remains respected by quick jumps.

## Map-first design and regional outlook · 28 October 2026

The two-row header is superseded by a 48px operating row. Barlow Semi Condensed/Hind Siliguri replace the active typography; Palette plate 241 colors mapped OSM building uses while unknown use remains neutral. The Parliament snapshot retains actual use/amenity/office tags, courtyards and exclusive native/detail switching.

`/api/atlas/outlook?kind=air|flood` supplies validated CAMS global PM 2.5 (native three-hour steps, ~45km cells) or GloFAS v4 daily discharge at northeast reference queries. Playback starts paused, supports scrub/retry, labels valid/retrieval times, suppresses missing cells and invalid quartile pairs, deduplicates returned coordinates and rejects expired horizons. Run issue time/local accuracy are unavailable. These are not ground observations, calibrated inundation extents or flash-flood arrival predictions. Daily northeast model reaches are not yet validated against FFWC stations. Private delegate material is not distributed. See docs/DESIGN-OUTLOOK.md and docs/evidence/2026-10-28.

## Audit correction: northeast warning inference · 28 October 2026

The earlier harvest-warning implementation was not scientifically validated. Tests reproduced a seven-day maximum described as arriving within 72 hours, and missing discharge classified as safe with advice to defer harvest. The hardcoded bankfull/alert values had no cited calibration. A passing byte check proved deployment, not the validity of these recommendations.

- Geographic labels now identify query context near places, never an authoritative warning-station match.
- The available daily series maximum and its UTC model date are descriptive statistics, not surge arrival or warning lead time.
- Warning thresholds, field inundation, local crop-stage guidance and arrival predictions remain explicitly unavailable until validated official inputs are connected.
- Reach playback, ensemble ranges, clickable inspection, valid/retrieval times and missing-data behavior are preserved. Inspection closes on frame/lens/language changes to avoid stale values.
- National instruments retain a device clock, dated World Bank WDI annual series and CC 0 daily FX reference data. Full labels, periods, source links and unavailable states are accessible from Map → Bangladesh data on phones. No population billion/million conversion or live-FX claim is inferred.

## Rainfall / flood regression correction · 29 October 2026

A later release inferred normal/watch/alert/danger from unsupported 30/60/100 mm point-rain thresholds. It also classified the unmapped Narayanganj query as normal and excluded it from unavailable counts. This is superseded: all six station flood assessments remain unavailable until validated inputs exist. Five nearby query points retain complete 24-hour modeled rainfall totals with UTC interval bounds, retrieval time, units, source and an unvalidated station-match label; the sixth remains explicitly unmapped. Open-Meteo precipitation is a preceding-hour sum, so the interval starts one hour before the first returned timestamp and ends at the last. Missing, partial, negative, wrong-unit, nonconsecutive and expired series cannot become zero or normal.

This release excludes the unrelated uncommitted satellite, collage, instruments and solar-resource changes present in the primary checkout.

## Persistent sampled-place evidence · 30 October 2026

Approved follow-up: Population lens adds WorldPop 2025 R2025A native counts aggregated by pixel centre into 1 km UTM 46N cells, plus dated OSM school/hospital/clinic objects from fixed Geofabrik 261028 PBF. These are valid-pixel model sums and mapped objects, not census totals, live facilities, capacity or catchments. Unknown stays null; zero and positive tiny counts are distinct. Separate licences, source hashes, browser SHA verification, private R2 raw-input archive and exact-byte restore are documented in docs/PEOPLE-DATA.md. Current presentation questions now describe regional long-term solar resource and sampled night brightness independently of immutable archived questions. Automatic scheduler heartbeat/trigger provenance is separate from manual bootstraps and publication. Release evidence is in docs/evidence/people-2026-10-30; check its scheduler evidence before claiming an automatic publication.

Natural automatic publication verified: the 20:15 UTC cron archived 36 source responses and published snapshot 47b81fea-574b-4d29-950a-39e963d3c507 at 2026-10-29T20:16:08.250Z, with trigger_source=scheduled and platform outcome=ok on Worker abf 40126-2a6c-4024-b88d-7d566252e01f. Current/history pointers, 86/98 readings and exact deployed bytes were checked afterward. No manual production recollection was used in this release. Data reference remains separately dated/static.

The collage/industrial radiance now read immutable snapshots from private R2 and transactional D1 publication. Cron runs every 15 minutes, collecting when the last successful publication is at least 2 hours old. GET visitors never start GIBS/POWER acquisition. A 15-minute lease prevents concurrent collectors; raw responses archive before a validated snapshot and its normalized history publish atomically. A substantially incomplete run (under half of 98 readings) cannot replace last-good. Snapshots are fresh up to 4 hours, explicitly stale up to 7 days, then unavailable as current; older immutable history remains readable. The publish coverage gate is an engineering completeness rule, never a hazard threshold.

Sampling windows are shown by a map outline and are not administrative-district averages. Tile pixel spacing uses cosine(latitude); sensor-native resolution is separately unknown. Built-up fractions exclude nodata while coverage retains the full window. POWER retains its original averaging period/source/returned coordinates, is modeled, and has null observed coverage. Lower-bound bins show ≥ and do not enter exact-value rankings; acquisition dates/periods partition comparisons. No cooling-rate inference. Source/status and history endpoints: /api/atlas/sources, /api/atlas/history, /api/atlas/history?place=...&signal=..., immutable /api/atlas/history?snapshot=... . History starts with this collection release; it is not invented backfill.

A browser walkthrough also found a pre-existing Parliament custom-layer frame crash. The repaired MapLibre 6/Three integration uses the supplied projection matrix and local Mercator metre scale; shared canvas remains map-owned. The schematic model is local MIT Three.js r168; only its own OSM extrusion is filtered, neighbours remain mapped. 2D/outside-detail model visibility is respected.

## Planning provenance audit · 30 October 2026

Nemotron's Phase 1 contracts were retained but unsupported authority claims corrected: the study bbox derives from the population grid, not reviewed DNCC/DSCC geometry. Legacy river locations/codes/thresholds/datum remain unverified with no captured official record match. All flood tiers remain unavailable/null. DDM actually embeds 1,950 coordinate-bearing JSON records, five inside that study extent; only aggregate source review metadata is published, with actual retrieval time and unknown source update date. Imported register/pins remain 0; source presence is not readiness. A finite/paired/in-extent geometry and dated location/publication review gate plus public-field projection prevent a bare mappable boolean or contacts from becoming public geometry.

The bilingual flood desk now exposes this distinction in a 36 px disclosure independent of external rainfall latency; late-language responses cannot overwrite detached rows. The satellite contract now awaits all 16 cases sequentially and tests negative-cache expiry offline; 13 mutation checks pass. All 15 configured suites, typecheck and 8 viewport/language cases passed; independent reviewers closed source/UI findings. See docs/DHAKA-PLANNING-PROVENANCE.md and docs/evidence/planning-audit-2026-10-30 for source hashes and release proof. No new shelter pins, routes or roof-safety claims are introduced.


## Repository and user-flow reconciliation · 4 November 2026

Remote main 63fa06a was clean and has no GitHub PRs/issues or other remote branches. Local backup 211061c/5628c74 contains superseded source work and unresolved merge artifacts; the independently useful national-ledger labels/grouping were recovered surgically, including nine previously hidden series. Old October 30 uncommitted build stamps are preserved in a named recovery stash, not reapplied over November. Historical live screenshots/API receipts retain their original dated evidence folder.

Current source-height policy supersedes the October estimates: 4,076 footprints / 14 courtyards remain, 8 explicit OSM height tags extrude, 4,068 unknown heights stay flat. Streamed provider render_height is not an original source-height tag. The inherited Parliament scene survives in a separate nongeographic reference viewer. Radar is explicitly played and all playback pauses on user input/hidden/exit/reducedmotion. No new hazard/shelter inference.

Watch labels/category/value/source/time are exposed to assistive tech and AQI category remains visible. Named modular edge instruments replace the misleading axial-grid compliance explanation. Seven dialogs have accessible headings; menu dismissal and visible focus return are tested. Hourly air values are available in a dated table. Menu labels now originate in canonical English, fixing Bengali text persisting in English mode. National desk renders even with removed header strip.

Weather/air/wind reject invalid/stale/future current values, wrong units/offset and nulls. Both rainfall endpoints share strict 24-hour parsing. CI's missing-token success means validation only and says so; actual authenticated deploy uses canonical script and live byte gates. The original claimed November 4 live build was not accepted as proof. Follow current release receipt for actual build/version.

The first November 4 canonical attempt passed live byte/API checks but exposed an obsolete satellite gate requiring undated NASA paths. The repaired gate independently decodes the advertised dated image and verifies fourUTCday freshness, exact source registry, complete radar entry and truthful mixed/unavailable envelopes. It reports genuine outages asDEGRADED; standalone provider smoke remains strict. A fresh reviewer also reproduced transparent-pixel and malformed-PNG falsegreens in the shared decoder; alpha/tRNS/signature/chunk/scanline validation now rejects them.17 configured suites and independent gate review pass; see the finalrelease receipt for canonical rerun/live result.


## Low-angle exploration and release audit · 6 November 2026

MiniMax main c814d4b was reconciled; no GitHub PRs existed. Passing source-string assertions had enforced provider-derived heights and missed reversed strafe, idle animation and competing native keyboard input. Low-angle exploration now preserves unknown-flat/source-height policy, deduplicates rendered stable IDs, uses map-centre external links and stops on task/manual/hidden/exit changes. The camera value is a qualified model-plane estimate, independently fitted, not surveyed eye height. All 4,076 footprints/14 courtyards remain.

Transit has bounded cancellation/race protection and reason/time/Retry;17 mapped registry stations includes an extension and does not assert operational service. Export validates nonempty source GeoJSON before completeness claims. walk.js is now stamped/preflighted/byte-verified.23 configured suites, typecheck/preflight, actual EN/BN phone/tablet/desktop and enlarged-text pixels pass; a separate reviewer passed final source/UI. Current CSS was already modular, so the report's axial explanation was stale. See docs/evidence/audit-2026-11-06 for preview and actual release outcome. Account API 503 is evidence of an authenticated endpoint failure, not proof of a global Cloudflare outage.


Nov 6 final canonical release completed: build dhaka-atlas-20261106-1793960499-a029aed, Worker 4553db11-3d0b-44ee-a15d-06344a0d5203. Cloudflare recovered. Actual release gates also exposed obsolete research headings and a Worker JPEG content-length falsegreen; repaired without weakening exactdate decoding. Browser decode/read/context failures now refuse availability, Worker bounded JPEG variation tests pass,60-second no-store availability retains realchecktimes. Exactlivebytes/13 APIs/98of98 collage/snapshot/population/planning checks pass. Night-radiance imagery explicitly unavailable. Final EN/BN live screenshots and receipt: docs/evidence/audit-2026-11-06.


## Skyline source coverage · 23 November 2026

The owner reported missing CBD towers. Audit found default city zoom 13 below building minzoom 14, Parliament-only explicit heights, provider defaults restored by later agents, walk extrusions surviving 2D, and walk area links resetting to Old Dhaka. Current opening camera frames Tejgaon at zoom 16.5; existing district jumps remain. A new city-height source contains 276 actual OSM footprints with explicit tags, plus Pinnacle’s published project height 152.3 m with its conflicting OSM 120 m preserved. Unknown native heights stay flat; no levels-to-metres conversion. Captures cover three specific bboxes, not continuous city coverage; only two tagged footprints were found in the Gulshan capture. Geometry is simple source-footprint massing, not roofs/podiums or a survey.

Walk links honor initial Parliament/Tejgaon intent once and preserve manual navigation. All extrusion visibility respects 2D and exclusive Parliament detail. Source inspection exposes height method/date/URL/conflict. Default-camera regression falsifies the old invisible-building opening; source/failure/2D and deep-link behavior tests pass. Independent review passed source and normal phone/tablet/desktop pixels; enlarged Bengali remains readable but its inherited large watch strip obscures much of the map, an unresolved spatial limitation. Current NASA capabilities were refreshed through the official script after the prior dated fixture aged beyond its test window. See docs/evidence/skyline-2026-11-23 for final tests/release outcome.


Nov 23 deployment: source 1a9ff31 reached production as build dhaka-atlas-20261123-1795412953-1a9ff31 / Worker 2a58aacf-b44b-42c4-8f75-93d625f1b80c. All 24 local suites, typecheck, 13 live APIs and exact deployed asset hashes pass. Browser confirms the tower cluster. Canonical release stopped at its health threshold of at most one quiet satellite instrument: daytime heat is stale and AOD has no observation, yielding 70/98 readings. The gate was preserved. Remaining snapshot/population/planning checks run separately pass; overall release remains degraded, not all-feeds healthy. Receipt: docs/evidence/skyline-2026-11-23/release.txt.

## Approved reliability scope · 25 November 2026

Owner approved phases 0–6 in `docs/plans/next-scope-2026-11-25.md`. PR #2 was independently reconciled and closed as superseded; inherited phone watch CSS was retained and verified. Preserve the new shared publication validator, original schema-3 compatibility and method metadata without retroactive backfill. Future timestamps and mismatched reading/source basis cannot publish. Local sources start at style readiness, independent registries run in parallel, and Parliament loads on demand with explicit failure Retry. Manual input, searches and lens changes retire older camera intent. Population, optional desks, watch and solar tasks have cancellation/single ownership; hidden pages stop recurring work.

The 276 CBD and 4,076 Parliament footprints remain unchanged. The ten-building source review adds no geometry; source coverage and conflicts are disclosed in Map evidence. Source health distinguishes collector age from observation age, and stored comparison refuses missing methods, censored values or incompatible geometry. Phone rows carry full AQI category/model; doubled EN/BN text stays readable with two header rows and separate credits. Actual screenshots and independent review are in `docs/evidence/next-scope-2026-11-25/`.

Canonical release now preserves receipts and runs all independent postchecks even after an earlier failure. Push CI validates only, manual CI releases serialize, and local canonical writers check active manual CI. This is not a distributed atomic lock across arbitrary hosts. Satellite thresholds remain coverage≥60% and at most one quiet instrument; collection publication remains≥50%. Do not turn upstream degradation into software success or invent history to make comparisons appear available. Release outcome is recorded separately after deployment.

Nov 25 final canonical release: build dhaka-atlas-20261125-1795597188-b41633e, Worker 007e0057-ca7b-4e75-9051-83258c1f3388. All required stages passed; release accepted with explicitly degraded data (83/98 readings, one quiet AOD instrument). Initial imagery false-availability check failed and is retained; a fresh canonical run passed every gate with no scientific threshold change. Expected health/build converged on the custom domain and direct Worker. Actual live EN/BN map, coverage and history-refusal UI verified. Receipt and logs: docs/evidence/next-scope-2026-11-25/release-final. Legacy history remains unchanged and cannot be compared without recorded methods and two compatible dates.

Owner decision, 29 Nov 2026: floor-count heights are kept as labelled estimates. This supersedes the 23 Nov "no levels-to-metres conversion" rule above. Where OSM has no explicit height but has `levels` or `building:levels`, height = levels × 3.5 m, marked `height_method: estimated-from-levels` and `height_tier: estimated`, and the disclosure says so (commit 0a84c20). Explicit heights always win over estimates. Footprints with neither stay flat. Do not revert this, and do not extend it to footprint-area or usage guesses.
