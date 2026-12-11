# Narrow phones, map performance and the Terra transition

11 December 2026

## Narrow phone verification

At 320 × 568, the previous Watch occupied 131 px and the credits 104 px. The live design gate recorded a map-area exception at 45%. The narrow layout now keeps flood and AQI on full rows and groups shorter readings when there is room. At doubled text the grid gives each reading a full row. The full credits remain scrollable by touch and keyboard in their own region. An independent Chromium check with a long AQI band measured 60.42% visible map in both languages after alignment, a 41 px header, a 104–124 px Watch and a 36 px credit row. The same check verified the credits can scroll without panning the map.

The release gate adds 320 px English and Bengali at normal and doubled text, retires the 320 px map-area exception and checks that the former credit and Watch dimensions fail. The 390 px doubled-text Watch limit stays at 248 px. The 320 px limit is 280 px, based on the complete three-line Bengali AQI reading and modeled wind. A tested earlier two-column version reached 346 px. The narrow credit row reserves its full height before the first resize measurement. A brief generic map-layer failure uses a short visible status in the map key.

The first full release gate caught a 280 px Bengali Watch at 390 px with doubled text. The category now uses the full inner width on its continuation line. Hind Siliguri retains its original line height. With the same long AQI reading, the final check measured 231 px at 390 px and 270 px at 320 px, with all readings unclipped.

## Work removed from the map

The renderer and the reviewed building lookup share the same PMTiles range header and fingerprint. The reviewed layer previously added an independent HEAD request. The current path keeps the two archive ranges, preserves the mismatch check and skips unchanged campus calculations and layer updates during short pans. Ordinary elevation and street views retain their source data and layout. The building contracts cover the absence of the redundant HEAD, repeated camera frames, wrong fingerprints, failed tile recovery and 2D.

The paired Chromium script is `node scripts/benchmark-atlas.mjs http://localhost:<baseline> http://localhost:<candidate>`. Both servers require the same local archives. It counts the first correct inspection, uses alternating run order, distinguishes cold and warm navigation and reports pan p95 only with enough frames. A heavily contended run returned a single pan frame and stalled on tile settlement. It did not establish the 20% elapsed-time target or a valid pan comparison. ADB found no attached device. Local participant testing also remains pending.

The paired retry completed 24 Chromium trials across two batches with reversed run order. The prior build was `1b30466` and the candidate client was `5402f94`. The archive HEAD appeared in all 12 baseline trials and zero candidate trials. The median cold inspection was 4,034 ms baseline and 4,973 ms candidate. The median warm inspection was 1,362 ms baseline and 1,232 ms candidate. A smaller timing trace showed the cold direction reversing across pairs and most startup time passing before the height files started. Cold pan frames often fell below the 15-frame minimum on shared-host software WebGL. The timings do not meet the 20% target or establish a reliable pan comparison.

## Terra and the heat gap

NASA confirms that Terra stopped acquiring observations on 1 December. The collector refuses a current value once the mission end falls beyond the product's existing freshness window. The app gives the reason in English and Bengali, preserves the original observation archives and records the acquisition end separately in source health. No cutoff was extended. [NASA Earthdata](https://www.earthdata.nasa.gov/data/alerts-outages/new-terra-observations-cease-december-1-2026)

The NOAA-20 VIIRS daytime and night-time products cleared the production decoder at all 14 atlas sites across the 8, 9 and 10 December acquisitions. All 25 pixels in each sampled window were usable. On 10 December the site-window means ranged from 299.924 to 301.988 K by day and from 287.708 to 292.220 K by night. Aqua TES had no daytime coverage at these sites on 8 and 9 December and less complete coverage on 10 December. NOAA-20 is the new heat source, with the GIBS-advertised temperature palette at level 7 and its own identifiers. [GIBS capabilities](https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/WMTSCapabilities.xml)

The version 2 publication contract checks NOAA-20 IDs, Kelvin palette bounds and the recorded processing method. Version 1 and original schema-3 observations retain their Terra IDs and remain available to pinned briefs. Mixing products inside a publication fails validation. The Terra NDVI composite retains its own freshness window.


## Production verification

The canonical release accepted build `dhaka-atlas-20261211-1797006499-5402f94` during the overlap with the previous 70-of-98 Terra snapshot. All 17 required stages and the previous-deployment check passed, including 74 live design cases. The follow-up manual collection used the normal scheduler entry point and published a complete 98-of-98 version 2 snapshot, `f69802b9-7902-4a08-96af-089958de0dfc`. Each heat product contributed 14 readings from 10 December. The live verifiers passed against that snapshot. Both snapshots behind the shared Uttara brief retained their original version 1 product IDs and observation dates. The committed production assets matched the live SHA-256 results at `fb1ce3d`.
