# Evidence

What this directory is for: a claim in this repository is worth what a reader
can check, so every audit, gate run and release records what it measured here
rather than in a summary someone has to trust.

## Retention

Evidence is kept for its **argument**, not for its pixels.

- **Keep** the record of any decision that still binds the code: a data
  correction, a source review, a release receipt, a gate run whose verdict a
  later change must not silently undo.
- **Keep** the geometry the gate reads by default
  (`reconciliation-2026-11-04/geometry.json` is the fallback input of
  `scripts/check-ui-geometry.mjs`).
- **Prune** screenshot bulk from superseded audits. On 2026-12-07 five
  screenshot-only folders from the November dialog and city audits were
  removed — 75 MB of PNGs that no document referenced and no script read.
  The JSON records of those same audits were kept where they existed.

A folder that exists only because a script wrote it is not evidence until
somebody reads it. `scripts/test-msh-geometry.mjs` writes a dated folder on
every local run; that is a working directory, not a record, and the release
flow should not sweep it into a commit by accident.

## Index

Sizes are as of 2026-12-07, after the prune.

| Folder | Size | Files | PNGs | What it records |
|---|---|---|---|---|
| `2026-10-28` | 808K | 17 | 15 | First atlas audit |
| `audit-2026-11-06` | 1.3M | 22 | 16 | Anti-slop and prose audit |
| `data-foundation-2026-10-30` | 1.2M | 20 | 16 | Data-foundation audit |
| `dhaka-reliability-release-2026-12-01` | 24K | 5 | 0 | Release receipt and logs |
| `flood-correction-2026-10-29` | 1.4M | 22 | 18 | River/flood correction |
| `minimax-audit-2026-10-28` | 2.3M | 27 | 25 | Early full-codebase audit |
| `msh-2026-11-03` | 2.2M | 7 | 0 | MSH measurement record |
| `msh-2026-11-05` | 216K | 8 | 6 | MSH audit, city lens |
| `msh-2026-11-05-walk` | 1.0M | 8 | 6 | MSH audit, walk lens |
| `msh-2026-11-12-walk` | 324K | 8 | 6 | MSH audit, walk lens |
| `msh-2026-11-20-walk` | 340K | 8 | 6 | MSH audit, walk lens |
| `msh-gate-20261204-*` | 60K | 4 | 0 | Geometry gate run |
| `msh-gate-20261207-*` | 60K | 4 | 0 | Geometry gate run |
| `next-scope-2026-11-25` | 2.6M | 72 | 0 | Release logs and reconciliation |
| `night-lights-2026-11-20` | 12K | 3 | 0 | VIIRS night-lights source check |
| `people-2026-10-30` | 1.8M | 26 | 0 | Population grid provenance |
| `planning-audit-2026-10-30` | 1.2M | 21 | 0 | Planning provenance audit |
| `reconciliation-2026-11-04` | 1.7M | 33 | 22 | Reconciliation + default gate geometry |
| `slop-runtime-2026-12-07` | 24K | 1 | 0 | First runtime-lane record: 5 viewports × 2 languages |
| `skyline-2026-11-23` | 1.1M | 14 | 0 | Skyline source-height audit |
| `urban-grain-pilot-2026-11-25` | 2.3M | 30 | 0 | Urban-grain pilot evidence |

## Removed on 2026-12-07

| Folder | Size | Why |
|---|---|---|
| `msh-dialogs-2026-11-20` | 26M | 42 dialog screenshots, no reader |
| `msh-dialogs-2026-11-12` | 25M | 42 dialog screenshots, no reader |
| `msh-2026-11-20-city` | 9.3M | superseded city audit frames |
| `msh-2026-11-12-city` | 9.3M | superseded city audit frames |
| `city-massing-2026-11-20` | 5.8M | superseded massing frames |

Total removed: 75 MB. The deletions are in git history, so any frame can be
recovered by path and date.
