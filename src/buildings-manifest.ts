/**
 * Provenance manifest for the baked Greater Dhaka building fabric.
 *
 * The PMTiles archives themselves live in R2 and are too large for git, so
 * this manifest is the committed, checkable claim about what they contain:
 * how many footprints, where they came from, and how each height was sourced.
 * `scripts/test-buildings-manifest.mjs` holds it against the bake evidence in
 * `docs/evidence/buildings-bake-2026-11-26/stats.json`; a rebake must update
 * both together or the suite fails.
 *
 * Baking pipeline: `scripts/bake-buildings.py` (Overture Maps 2026-11-18.0
 * footprints; heights by the ladder measured → floors × 3.3 m → Google Open
 * Buildings 2.5D Temporal 2023 → GHSL R2023A 2018 cell average → flat 0 m).
 * Unknown heights stay flat — no class default is ever invented.
 */
export const BUILDINGS_MANIFEST = {
  count: 1367232,
  bbox: [90.25, 23.61, 90.53, 23.93],
  release: "2026-11-18.0",
  height: {
    measured: 662,
    floors: 29383,
    google: 933082,
    ghsl: 259202,
    estimated: 144903,
  },
  source: {
    ms: 80791,
    google: 246985,
    osm: 1039456,
  },
  pmtiles: {
    bytes: 59749753,
    sha256: "8b0a98efff92e1613ecc3ccd1d35f0f1f6c0777f81c7050e1222e8ba75c030c1",
  },
  waterways: {
    features: 663,
    bytes: 389698,
    sha256: "e85812958057a33e1aa26ee95acecdb91b5bebd5f4f2b7fb9d7ec1719520cbb2",
  },
} as const;
