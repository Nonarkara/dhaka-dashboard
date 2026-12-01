# Dhaka reliability checkpoint

1 December 2026 · Baseline main 80b59dc

## Repository and imagery

- The first failed main CI is run 46266827054. Its fixture captured 23 November and named 22 November as the latest NOAA-20 radiance. The release contract had aged that offline fixture against the current clock.
- PR #3 refreshed the 30 November capture. Re-running the generator against NASA produced a 1 December capture with 1,332 layers. The newer generated pair supersedes the PR's contents.
- The older night-lights branch d053bf5 targets the same NOAA-20 overlay already on main through 0cc7857. Its old generated dates and tests are unnecessary. Keep the branch for reference.
- The recovery stash changes four files. The changes are older application build and cache stamps. Retain it as release archaeology. The original flood-correction path has no checkout.
- The release contract now replays catalogue age at capture and requires generated Worker dates to agree with the fixture. The runtime validation and live release checks still judge current data. PR validation uses read-only permissions and its own concurrency group.
- NASA catalogue advertised 1 December for NOAA-20 radiance. Independently decoded Dhaka z8/192/110 tiles showed valid content on 29 and 30 November and no opaque pixels on 1 December at probe time. The catalogue date alone cannot establish coverage at this location.

## First building trace

Decoded the centre zoom-15 tile in each location from the public PMTiles R2 route. The object was 59,749,753 bytes with ETag 1f843ad7746473665e9c290e746137ac. Tile fragments may include duplicates and partial footprints. Counts describe decoded rows.

| Scene | Tile x/y | Rows | Findings |
|---|---|---:|---|
| Old Dhaka | 24613/14161 | 5,003 | 2,830 Google raster estimates, 2,016 floor estimates, 155 GHSL estimates and 2 published height fields. Dholaikhal Navana Tower renders from a 52.8 m floor estimate. |
| Motijheel | 24613/14159 | 1,697 | City Centre is present as City center, OSM provider code and 118 m. BIWTA is present at 99 m from floors. CTBUH's 171 m is to architectural top. The difference in reference remains unresolved. |
| Parliament | 24610/14156 | 1,051 | 889 Google raster, 129 GHSL, 31 floor, one explicit and one unknown. This is the centre tile of the city archive. The distinct Parliament footprint overlay can appear over that archive. Rendered overlap and courtyard visibility still need browser proof. |
| Tejgaon | 24613/14155 | 2,027 | Shanta Pinnacle is present at 120 m in the archive. Its reviewed layer uses a 152.3 m project manager record and preserves the 120 m OSM value. Both layer visibility conditions can hold at the same time. Actual visible overlap still needs browser proof. |

The baked archive exports a provider code but no stable source feature ID in its property payload. Its 3.3 m per floor formula comes from the Overture bake. The owner approved 3.5 m per OSM level in the separate Parliament path. City raster values are capped by footprint area, and GHSL adds a second cap. The numbers describe rendered estimates and do not establish the roof height of any building. Tropical Homes lists TA Tower at 468 DIT Road, Malibagh as G+44. A confirmed completed footprint and a verified 50-storey building remain unresolved.

The smallest proposed map follow-up is a traceable precedence rule for source-backed overlays, with the exact same winner in paint and inspection. Prove the conflict and failure states on Pinnacle and at the Parliament transition before extending it. A small pinned archive sample can validate source IDs, part/parent relationships, source dates and raster substitutions before the production object changes.
