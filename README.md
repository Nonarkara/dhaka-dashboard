# DHKx 3D Atlas & Civic Dashboard — Dhaka, block by block

**Live: [dhaka.nonarkara.org](https://dhaka.nonarkara.org)** · বাংলা / English · Phone-first

A 3D civic atlas and operational dashboard for Greater Metropolitan Dhaka where every building, river gauge, export corridor, and atmospheric sensor carries its source, collection time, reporting units, and license terms.

---

## 1. Capabilities & Lenses

DHKx bridges urban morphology, delta hydrology, macroeconomic industry, and environmental monitoring across 16 interactive lenses:

| Lens | What you see | Data Provider / Sources |
|---|---|---|
| **City in 3D** | Full Greater Dhaka Overture Maps 3D building PMTiles (OSM height tags → floor counts × 3.3 m → Google Open Buildings 2.5D Temporal 2023 → GHSL 2018 → unknown flat 0 m), plus 276 source-height CBD footprints, local Parliament detail preserving courtyards, 663 OSM waterway lines, satellite imagery, and landmark references | Overture Maps (OSM/Microsoft/Google), Google Open Buildings 2.5D (2023), GHSL (EC JRC 2018), OpenFreeMap, Esri Satellite |
| **Height confidence** | Greater Dhaka building extrusions coloured by height source (OSM tag, floor count, Google 2.5D 2023, GHSL 2018, or unknown flat) | Overture Maps, Google Open Buildings 2.5D, GHSL |
| **Low-angle map** | A street-scale view walked with the keys, with an itinerary of six measured places and a camera height solved from the projection rather than asserted. Only explicit source heights extrude; unknown heights stay flat. Projection-model camera estimates are not surveyed eye height. Counts are unique identified rendered footprints, published only once the map has settled; the external scene link uses the map centre | OpenStreetMap / OpenFreeMap; credited external Location Scout link |
| **River outlook** | Northeast GloFAS daily model reaches with ensemble quartiles and available-series maxima; Dhaka reference station registry has no connected observations or calibrated warnings | Bangladesh Water Development Board (BWDB) / FFWC |
| **Population** | Dated WorldPop 2025 estimates in 1 km cells and 2,181 mapped school/healthcare objects; no census or capacity inference | WorldPop / OpenStreetMap |
| **Economic engine** | Ready-Made Garment (RMG) export corridors, Savar DEPZ, Adamjee EPZ, Motijheel financial district, and wholesale hubs (Kawran Bazar, Islampur, Chawkbazar) | Export Promotion Bureau (EPB), Bangladesh Bank, DSE |
| **Transit & Metro** | The network registry read live by the Metro desk: MRT Line 6 alignment with its 17 stations, Dhaka Elevated Expressway, three inter-district bus terminals (Gabtoli, Mohakhali, Sayedabad) and Dhaka Airport railway station. Sadarghat launch terminal and Kamalapur remain mapped landmarks | DMTCL, DTCA, Bangladesh Railway, BIWTA |
| **Air forecast** | Regional CAMS PM 2.5 playback at approximately 45 km in native three-hour steps for the next 48 hours; city-center 72-hour timeline remains in the air desk | Copernicus CAMS / Open-Meteo |
| **Brick kilns & smoke** | Explicit unavailable state until FIRMS retrieval is configured; surface wind only, no 925 hPa field | NASA FIRMS (VIIRS NOAA-20 375m), ECMWF |
| **Architectural heritage** | Mughal, colonial, and modern masterworks: Lalbagh Fort (1678), Ahsan Manzil (1872), Louis Kahn's Jatiya Sangsad Bhaban (1982), Curzon Hall (1904) | Directorate of Archaeology, Survey of Bangladesh |
| **Rain · next 24 h** | Validated 24-hour precipitation totals at five query points; not catchment averages or flood risk | Open-Meteo High-Resolution Precipitation Models |
| **Rain radar** | Live Doppler radar precipitation loop over the Bengal Delta | RainViewer Doppler Radar Mosaic |
| **Satellite clouds** | Daily true-color atmospheric cloud reflectance | NASA GIBS / NOAA-20 VIIRS True Color |
| **Night lights** | Nighttime radiance and urban electrification patterns, measured by the NOAA-20 VIIRS Day/Night Band (Suomi NPP's product was retired by NASA on 2026-11-02) | NASA GIBS / NOAA-20 VIIRS Day/Night Band |
| **Satellite flood detection** | Dated VIIRS combined one-day flood-detection imagery; not a forecast of local arrival or field impacts | NASA GIBS |
| **Satellite aerosol (AOD)** | Dated MODIS MAIAC atmospheric aerosol column; not ground-level PM 2.5 | NASA GIBS |

---

## 2. Macroeconomic & Industrial Engine

The eight macroeconomic indicator definitions and industrial corridors are retained as a reference registry. Numeric values are unavailable because the original implementation supplied undated constants rather than retrieved bulletins. The interface links to providers and explicitly shows the missing dated bulletin. It must not be used as a live market or inflation monitor.

Rivers likewise retain station geography and threshold references, but current levels and trends are null until a verified observation feed is connected. Registry thresholds are unverified and are not an operational flood warning service.

---

## 3. Hydrology & River Ring

DHKx retains six legacy river-station reference locations; authoritative location/code/threshold matches and vertical datums remain unverified. The benchmarks below are unverified registry entries; current observations are not connected:
- **Buriganga River at Dhaka (Mill Barrage)**: Danger Level 5.55 m (vertical datum unverified)
- **Turag River at Mirpur**: Danger Level 5.50 m (vertical datum unverified)
- **Balu River at Demra**: Danger Level 5.75 m (vertical datum unverified)
- **Shitalakshya River at Narayanganj**: Danger Level 5.50 m (vertical datum unverified)
- **Tongi Khal at Tongi**: Danger Level 6.08 m (vertical datum unverified)
- **Dhaleshwari River at Rekabi Bazar**: Danger Level 5.18 m (vertical datum unverified)

---

## 4. Architecture & API Endpoints

The dashboard runs on a Cloudflare Worker serving a zero-bundle-overhead static application and a public read-only API with native rate limiting (600 req/min):

| Endpoint | Method | Response & Description |
|---|---|---|
| `/api/health` | GET | Liveness, build stamp, and runtime status |
| `/api/atlas/buildings` | GET | Greater Dhaka 3D buildings and waterways PMTiles pointers, bbox, height provenance hierarchy, and attributions |
| `/api/atlas/areas` | GET | 14 curated districts with bilingual descriptions and camera coordinates |
| `/api/atlas/districts` | GET | DNCC & DSCC municipal divisions and administrative thanas |
| `/api/atlas/at-this-point?lat=&lng=` | GET | Nearest weather station, river gauge, and geographic bbox containment |
| `/api/atlas/weather` | GET | Current weather, humidity, apparent temp, and 3-day forecast |
| `/api/atlas/air-quality` | GET | City-center CAMS model timeline; seven locations are a reference registry |
| `/api/atlas/rainfall` | GET | 24-hour rainfall accumulation across 5 catchment basins |
| `/api/atlas/fires` | GET | NASA FIRMS active fire hotspots in Savar/Gazipur kiln arcs |
| `/api/atlas/wind` | GET | Modeled surface wind; pressure-level transport and pollution attribution unavailable |
| `/api/atlas/outlook?kind=air` or `kind=flood` | GET | Regional CAMS PM 2.5 / GloFAS daily discharge playback; warning/arrival/harvest guidance unavailable |
| `/api/atlas/instruments` | GET | Dated national World Bank annual series and daily CC 0 FX references; partial failure metadata |
| `/api/atlas/people` | GET | WorldPop 2025 population model and dated OSM facility reference manifest; asset hashes and source limits |
| `/api/atlas/environment` | GET | Dated NASA GIBS WMTS endpoints and RainViewer radar metadata |
| `/api/atlas/earthquake` | GET | USGS seismic events in the Bengal Basin and Dauki Fault zone |
| `/api/atlas/search?q=` | GET | Address geocoder bounded to Greater Dhaka |
| `/api/atlas/export` | GET | GeoJSON export of landmarks, rivers, and transit features |
| `/api/atlas/sources` | GET | Persistent collector status, source coverage and last successful collection |
| `/api/atlas/history` | GET | Stored snapshots or per-place/per-instrument history; links to original metadata |
| `/api/atlas/collage` | GET | Seven instruments near sampled places; stored snapshot with age and sampling footprint |
| `/api/atlas/watch` | GET | Real-time status indicators for flood, air, weather, and economy |
| `/api/dhaka/rivers` | GET | Reference station registry; current readings unavailable |
| `/api/dhaka/population` | GET | WorldPop 2025 population grid in 1 km cells; modeled, not census |
| `/api/dhaka/facilities` | GET | Dated OSM school, hospital and clinic objects; not capacity or service coverage |
| `/api/dhaka/ffwc` | GET | Flood Forecasting & Warning Centre source record and station registry; live gauge feed not validated |
| `/api/dhaka/shelters` | GET | Dated DDM source-structure review; imported register and publication eligibility are separate from source counts/readiness |
| `/api/dhaka/economy` | GET | Sourced macroeconomic indicators and EPZ industrial clusters |
| `/api/dhaka/transit` | GET | MRT Line 6 stations, elevated expressway, and transit hubs |

---

## 5. Design DNA & Anti-Slop Discipline

Following Dieter Rams' ten principles of good design and Sanzo Wada's color theory:
- **Palette**: Wada Sanzo Delta Night (`#0d171d`), Bengal River Cobalt (`#257da4`), Terracotta Brick (`#d9583b`), and Pale Parchment Cream (`#f5f0dc`).
- **Sharp Modernist Hairlines**: 0px border-radius, zero box-shadows, zero decorative gradients.
- **Responsive Geometry**: Tested phone-first at 390px viewport width with zero horizontal overflow.
- **Bilingual**: Instant toggle between Bengali (বাংলা) and English.

---

## 6. Build, Test & Deployment

```bash
# Typecheck
npm run typecheck

# Verify datasets and schema
npm run verify

# Run test contract suite
npm test

# Stamp deterministic build ID
npm run stamp

# Deploy to Cloudflare Workers edge (dhaka.nonarkara.org)
npm run deploy:live
```

---

## 7. Institutional Attribution

Built by **Dr Non Arkaraprasertkul**, Senior Expert in Smart City Promotion at the Digital Economy Promotion Agency (DEPA) of Thailand. Dedicated to sustainable delta urbanism, civic open data, and smart city twin comparative research across Southeast Asia and South Asia.

Planning provenance/source review: [docs/DHAKA-PLANNING-PROVENANCE.md](docs/DHAKA-PLANNING-PROVENANCE.md). The study extent derives from the population grid, not municipal polygons. DDM embeds coordinates, but source points are unreviewed and no shelter records or pins have been imported.


## Reconciliation · 4 November 2026

All 17 dated national World Bank series and daily reference FX are available from the Bangladesh data desk in seven domains. The compact header does not need a separate instruments strip for this desk to work. Fractional rates retain decimals; failure of server-time synchronization is labelled as a device clock.

Current weather/air/wind validate source time, UTC offset, units and finite admissible values before caching. Rainfall requires 24 consecutive nonnegative hourly millimetre observations with a valid current interval. Its map points do not establish catchment coverage. Flood/shelter operational assessments remain unavailable.

The inherited geometric Parliament sketch is preserved at `/parliament-reference.html` as a bilingual, manually turnable nongeographic design study. The map retains all 4,076 dated OSM footprints and 14 courtyard rings; eight explicit source heights extrude, while 4,068 unknown heights remain flat. Provider-derived streamed `render_height` is not treated as an explicit source height.

Repository recovery and release proof: `docs/evidence/reconciliation-2026-11-04/`. Push CI validates without deploying; explicit manual CI releases and local authenticated releases use the same canonical `scripts/deploy-live.sh` gates as local shipping. There are 35 configured npm test suites, counted from package.json. The rendered gates run as separate release stages: `npm run test:browser` (MSH geometry, wrangler dev) and `npm run audit:slop:gate` (runtime design lane on production: every lens, seven viewports, EN/BN). The 31-suite count of 7 December 2026 included the browser gate, which moved out of the fast suite that day; the count returned to 31 on 12 December 2026 when the runtime design lane gained its own falsifier suite (`scripts/test-design-slop-runtime.mjs`), and rose to 32 on 14 December 2026 when the baked buildings dataset gained a committed provenance manifest (`scripts/test-buildings-manifest.mjs`), then to 33 on 15 December 2026 with the satellite-catalogue drift guard (`scripts/test-catalogue-drift.mjs`), and to 34 the same day when the Worker's magic numbers moved into `src/constants.ts` under a guard suite (`scripts/test-constants.mjs`), then to 35 with unit falsifiers for the GIBS PNG decoder (`scripts/test-gibs-png.mjs`). The release receipt validates the build and the lens/task evidence, including named screenshots. [Task geometry and independent review](docs/evidence/dhaka-task-geometry-2026-12-12/README.md).


## MiniMax follow-up audit · 6 November 2026

The low-angle exploration lens preserves keyboard controls, authored viewpoints and explicit source-height geometry. It does not establish a walking route, access or a pedestrian position. A/D directions, hidden/manual/exit interruption, reduced motion and late data attachment are covered by executable VM tests rather than source-string assertions. The default 75° pitch retains geographic context;85° remains the manual limit.

Transit now labels 17 mapped registry stations including the Kamalapur extension, without claiming 17 operating stations. Failures retain their reason/time and a working Retry; stale language responses cannot overwrite the current desk. Export validates each layer and reports malformed/missing collections as partial or unavailable.

The report's axial-grid claim is stale: protected STYLE.md and current CSS already specify modular map-edge instruments. The suite count is derived from package.json rather than restated here, because it moves whenever a contract is added. Deployment and live-build status are recorded separately in docs/evidence/audit-2026-11-06/; a successful test run does not prove a release, and an account API 503 alone does not establish a global Cloudflare outage.


## Skyline audit · 23 November 2026

The opening city camera now frames Tejgaon at building-visible zoom. A self-hosted layer adds 276 source-height footprints from captured OSM geometry in Tejgaon, Motijheel and part of Gulshan. This is partial coverage, not a complete skyline inventory or architectural model. Pinnacle uses the project manager’s published 152.3 m height, retains the conflicting OSM 120 m tag, and links both source records; its developer reports 40 storeys. No generic floor-to-metre conversion or provider default height is used.

Reproduce with `python3 scripts/bake-city-heights.py`; privacy-filtered input captures, source URLs/hashes and limitations are committed. Source inspection, 2D/offline behavior and the opening camera have behavioral regressions. Walk links to Parliament and Tejgaon now honor their area without overriding later manual navigation. Evidence: docs/evidence/skyline-2026-11-23.

## Reliability and evidence scope · 25 November 2026

Local reference layers start at style readiness and load independently. Parliament detail is acquired only for its extent, explicit area link or heritage lens; a default Tejgaon visit avoids its 2,212,734-byte uncompressed body (230,851 bytes with local gzip). Bounded requests, cancellation and single-flight refresh protect camera intent, population and the national/satellite desks. Closed optional desks start no evidence acquisition.

Publication validates exact instrument/place identities, dates, provenance, units, bounds and reading linkage. New snapshots record processing methods; original schema-3 archives keep their source IDs and missing metadata. Comparisons require compatible stored methods and sample geometry and refuse censored, static or incompatible observations. Source health and comparison controls are optional within the satellite desk. Skyline coverage is available in Map evidence; the ten-candidate review adds no unverified geometry.

The canonical release writes a structured receipt and independent stage logs to `.wrangler/releases/` (or `DHAKA_RELEASE_DIR`). Required software checks block upload; post-deploy checks all run and distinguish integrity failure from upstream degradation. Push CI validates only; explicit manual CI releases serialize. The local lock and active-CI check coordinate known writers, not arbitrary simultaneous hosts. No automatic rollback or history purge occurs. Scientific coverage thresholds remain unchanged.

Execution, measured geometry, independent reviews and measurement limits: `docs/evidence/next-scope-2026-11-25/verification.md`. Run `node scripts/check-ui-geometry.mjs docs/evidence/next-scope-2026-11-25/geometry.json docs/evidence/next-scope-2026-11-25/enlarged-geometry.json` for the captured-pixel budgets.
