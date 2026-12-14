# Baked buildings dataset — provenance and verification

14 December 2026

The Greater Dhaka 3D fabric is baked by `scripts/bake-buildings.py` from
Overture Maps release `2026-11-18.0` footprints inside the bounding box
`[90.25, 23.61, 90.53, 23.93]`. Each of the 1,367,232 footprints carries a
height in real metres and the source of that height, by this ladder
(`stats.json` is the bake's own output, committed verbatim):

| Height source | Count | Share | Meaning |
|---|---|---|---|
| `measured` | 662 | 0.0% | Overture `height` (OSM tag or survey) |
| `floors` | 29,383 | 2.1% | OSM `num_floors` × 3.3 m |
| `google` | 933,082 | 68.2% | Google Open Buildings 2.5D Temporal (2023), p75 of per-pixel height inside the footprint |
| `ghsl` | 259,202 | 19.0% | GHSL R2023A (2018): average height of the footprint's 100 m cell |
| `estimated` | 144,903 | 10.6% | Unknown height — flat footprint at 0 m, never an invented class default |

Footprint sources: OSM 1,039,456 · Google 246,985 · Microsoft 80,791.
Satellite heights are capped at `max(6 m, 4 × sqrt(footprint area))` so a
small sliver cannot stand tall on a neighbour's pixels. The archives served
from R2 (`tiles/dhaka-buildings-v1.pmtiles`, 59,749,753 bytes, SHA-256
`8b0a98efff92e1613ecc3ccd1d35f0f1f6c0777f81c7050e1222e8ba75c030c1`;
`tiles/dhaka-waterways-v1.pmtiles`, 389,698 bytes, SHA-256
`e85812958057a33e1aa26ee95acecdb91b5bebd5f4f2b7fb9d7ec1719520cbb2`) are
streamed by HTTP Range from `src/index.ts`. The 663 OSM waterway ways are
baked by `scripts/bake-osm-layers.py`.

## How this was verified (14 December 2026)

- Every count and percentile above was recounted from the bake's GeoJSONL
  intermediate (`out/dhaka-buildings.geojsonl`, gitignored): 1,367,232
  features; nonzero-height median 5.1 m, p90 12.4 m, p99 24.5 m, maximum
  260.0 m. The waterway GeoJSONL holds exactly 663 lines.
- The baked `out/dhaka-buildings.pmtiles` is 59,749,753 bytes — byte-identical
  in size to the live archive reported by `/api/atlas/buildings`.
- Live Range probes: prefix and suffix ranges return `206` with correct
  `Content-Range`; an out-of-range request returns `416`; a multi-range
  request falls back to `200` (the PMTiles client never sends one).
- The inspector names the source of every height (`Height source` /
  `উচ্চতার উৎস`): GHSL is labelled a cell average, floor counts an estimate
  at × 3.3 m, and OSM tags "not surveyed". Unknown heights read
  "Unknown · flat".

`src/buildings-manifest.ts` is the committed machine-readable form of this
evidence; `scripts/test-buildings-manifest.mjs` holds the manifest, this
evidence file, and the `/api/atlas/buildings` response together, so a rebake
cannot silently drift from the published claim.

## Known source anomaly

One `measured` feature carries the dataset maximum: at `[90.4052, 23.8651]`
(Uttara), a roughly 17 × 10 m residential footprint named "Rahman Dom-Inno
Avanzar" is tagged `height = 260 m` in OSM. That is implausible against
Dhaka's built skyline, but it is what the source states, and the inspector
labels measured heights "OSM height tag · not surveyed". Per the geographic
truth law the number is published as sourced rather than silently corrected
— a correction invented here would be a guessed depth of exactly the kind
the atlas refuses. If OpenStreetMap is later corrected, the next bake picks
it up through the same ladder. Of the 26 features at or above 80 m, eleven
are `measured`, nine `google`, six `floors`; the known Shanta Pinnacle
disagreement (152.3 m published against the 120 m OSM tag) is shown to the
reader as a conflict, not resolved by fiat.
