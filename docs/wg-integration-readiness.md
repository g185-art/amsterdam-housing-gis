# WG Core Tech final handoff — 2026-09-30

## Baseline and ownership

The frozen five-entity V0 contract commit `dd9563df3e14d926ea3d36cc7aafa9fb45d395b3`
is an ancestor of GitHub `main` at `94ef17cfa1ed19aa70bf3c4354a534036b296def`
(checked by fetching origin and Git ancestry). Building, RoomType, MonitorStatus,
Listing and HistoryEvent remain the only core entities. New WG Email/runtime work
is prepared separately for review; this audit does not merge Wang/Ke work.

Wang imports `outputs/Amsterdam-Housing-Watch/model/v0-client.js` → `readV0()`.
Its six return keys and null/error semantics are unchanged. See `wang-v0-handoff.md`
and `data-contract-v0.md`; do not import adapters or monitor internals in consumers.

## Ke validation intake (existing model, no second schema)

Submit evidence-backed corrections to `data/processed/student_housing_buildings.json`.
Preserve existing `id` → V0 `building_id`, provider and monitor IDs. Include exact
official sources and existing checked/verified timestamp fields. Preserve null for
unverified rent, area, eligibility and coordinates; paired WGS84 coordinates become
GeoJSON [longitude, latitude]. Building geography never asserts current availability.

Use the existing exporter `python3 scripts/export_student_housing.py`; commit its
required GIS output copies together with source changes. Run its `--check`, GIS tests,
and V0 consumer tests. `model/data-contract-v0.js` validates projected V0 entities;
`readV0()` already projects this registry through the existing GIS loader. Facts not
covered by a V0 field need a reviewed optional extension or new version, never a
competing consumer model. Static research must not be inserted into observed History
or used to promote a monitor to VERIFIED. Native room-type identity corrections
require the documented alias/migration review; never rewrite stored history IDs.

## Fresh local monitoring evidence

Existing installed extension was stopped/started using its own controls, without
changing adapters, parser behavior or stored observations. Times below are displayed
Europe/Amsterdam, 2026-09-30; these are a time-bounded audit sample, not permanent health.

| Target | V0 trust classification | Last check / successful parse | Evidence / qualification |
|---|---|---|---|
| OD South East | EXPERIMENTAL | 06:27:21 / 06:27:21 | Fresh parsed floorplans; no comprehensive qualification |
| OD Diemen | EXPERIMENTAL | 06:27:21 / 06:27:21 | Fresh parsed floorplans; no comprehensive qualification |
| SE Minervahaven | EXPERIMENTAL | 06:27:27 / 06:27:27 | Fresh target parse; Core/Essential availability unknown |
| Xior Karspeldreef | EXPERIMENTAL | 06:27:31 / 06:27:31 | Fresh parse; registry experimental, available branch unqualified |
| Xior Naritaweg | EXPERIMENTAL | 06:27:31 / 06:27:31 | Fresh parse; registry experimental, available branch unqualified |

Trust classifications apply the frozen projection rules to observed dashboard evidence;
no live VERIFIED qualification was added. Stale/lost-tab/failure remains ERROR; an
intentionally stopped monitor is OFFLINE. Ke's real-world validation is still required.

## Email acceptance and operational limitations

User explicitly confirmed verification received, subscription enabled and the single
OD South East synthetic housing alert received in Gmail. Prior isolated test reported
one HistoryEvent, one matching subscriber, one Resend HTTP 200 and no duplicate event.
That is accepted manual end-to-end evidence. No additional test mail sent in this audit.
Fixtures, delivery receipts, subscriber addresses, tokens and `.env` remain excluded.

The working local relay/FIFO/subscription implementation is preserved. Known V0 limits:
local single-writer storage; runtime must stay awake; dispatch ordering is not inbox
ordering; uncertain sends are not automatically retried; no guaranteed-delivery outbox.
When `.env` changes, stop the actual existing processes before `./dev --all`: that
command intentionally reuses healthy listeners and cannot reload their environment.
Never treat `emailConfigured` or API acceptance alone as proof of real inbox receipt.

## Review / merge gate

Review WG changes against main, then review Wang and Ke deliverables separately when
provided. Preserve the six-key consumer boundary, identity/provenance/null rules and
history dedup. Run contract/consumer, history/monitor, notification and GIS checks after
combining work. Do not merge credentials, subscriber stores, browser profiles or local
test artifacts. Do not claim final integration until both teammate branches are delivered,
reviewed and tested together. No Wang/Ke deliverable branches were identified in origin
at this audit; WG publication/review and teammate delivery are still pending.

## Verification in this audit

65 focused Node tests passed (contract/client, monitoring/history, Email/FIFO/UI,
GIS atlas/scope and integration); 10 Python GIS tests passed. Legacy background/bridge
checks, extension syntax/import/assets checks and GIS export consistency passed.
No test was weakened. This evidence does not upgrade live provider trust.
