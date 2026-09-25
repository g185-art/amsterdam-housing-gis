# GIS Data Foundation Implementation Plan

**Goal:** Deliver reproducible building/site GeoJSON and CSV for QGIS and future web maps, without changing the monitor.
**Architecture:** A versioned curated JSON source joins verified public-address evidence by stable building id. A Python standard-library exporter validates the complete batch before writing deterministic files. Market observations remain in the existing Chrome history store.
**Tech Stack:** Python 3.10+, JSON, RFC 7946 GeoJSON, UTF-8 CSV; existing Node regression suite.
**Spec:** The user's 2026-09-23 Phase 1 request and docs/gis-foundation.md. This latest scope supersedes the earlier web-map plan.

## Constraints

- Do not change runtime extension files, install/reload the extension, control QGIS, or build Phase 2.
- Source real addresses/coordinates only from saved repository evidence; historical prices are not current building-level prices.
- WGS84 coordinates; Point geometry uses [longitude, latitude]. Preserve unknown values as null.
- No QGIS dependency for generation or future web serving. No new Python dependencies.
- Existing unverified map prototype is retained and explicitly excluded from this deliverable.

## Tasks

- [x] Audit current runtime, history model, existing GIS prototype and public evidence; capture runtime hashes; run monitor baseline.
- [x] Add export tests first: identity, axes, missing geometry, invalid/partial/nonfinite coordinates, duplicate ids, invalid prices, deterministic regeneration, CSV types, check-mode drift and invalid-input output preservation.
- [x] Curate canonical building source plus raw provenance; implement validator/exporter and generate files.
- [x] Document building/observation contracts, QGIS steps, architecture and Phase 2 recommendation; update README.
- [x] Run all relevant tests, inspect generated data, compare runtime hashes, self-review against request, package portable GIS handoff.

## Review focus

Missing coordinates must not become (0,0); no dropping unlocated records. Swapped axes must fail the Amsterdam coverage check. Reused ids across providers must fail. Dynamic availability must not enter static output. Failed validation must not overwrite existing outputs. Re-running from another cwd must still use repository-relative defaults.

No Git repository is present; no commit/worktree claims. Work is performed inline. Evidence is retained under work/gis-foundation/.
