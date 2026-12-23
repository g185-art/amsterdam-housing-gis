# Closed Beta reconciliation

Baseline `281c38b` contains the reviewed histories of PR #3, #9, and #10.
PR #11 was incorporated by content in the earlier candidate, with local portal fixes.
For PR #5, the canonical data and five evidence documents are integrated from the
reviewed head `0d5f619`. GIS exports and the website catalog were regenerated.
The old provider-wide Xior warning was replaced by a dated note scoped to
Karspeldreef and Naritaweg. Issue #7 remains open on GitHub.

| Feature | Origin | Candidate | Integration action and verification |
|---|---|---|---|
| Monitoring controls | Extension dashboard and PR #3 validation | Local administrative routes retained | Private fixture endpoint adds sanitized read-only telemetry. Public build route isolation checked. |
| Listings and filters | Sprint listing-first route | Included | Existing availability rules distinguish stale and unavailable evidence. Browser checked. |
| GIS and detail pages | Canonical GIS and atlas | Included | Regenerated GIS, linked building map, verified five detail views. |
| History and pagination | V0 HistoryEvent consumer | Included | Browser fixture verified pagination and disconnected fallback. Aggregate statistics are not supplied by this candidate. |
| Application guidance and links | Catalog and manual source evidence | Included | Existing guidance and official outbound links preserved and browser checked. |
| Subscriptions | PR #9 and #11 | Included, optional | Portal configuration remains default-off. No real delivery. |
| Localization | EN, zh-CN, NL | Included | Localized runtime and evidence labels. Existing language regression checked. |

| Building | Before | After the PR #5 evidence update |
|---|---|---|
| OurDomain South East | €498–2443 building range, 10 types | €498.20 advertised starting price with unknown upper bound, refreshed room features and separate service charges. |
| OurDomain Diemen | €1029–1499, 6 types | €1058.95 advertised starting price with unknown upper bound, refreshed room features and separate service charges. |
| Student Experience Minervahaven | €1550 starting price, 6 types | Starting price retained, newer evidence dates, room ranges and facilities displayed. |
| Xior Karspeldreef | €932 starting price, 3 types | Starting price retained, newer room evidence and a 2026-11-13 property-specific conflict note. |
| Xior Naritaweg | €1337 starting price, 4 types | Starting price retained, newer room evidence and a 2026-11-13 property-specific conflict note. |

The PR #5 changes do not establish new addresses, coordinates, real vacancies,
or automation permission. Existing application guidance remains independently
scoped. The generated catalog is static evidence, and validated current V0
availability continues to control live status. No unpushed team work was available.

## Private telemetry and deployment

The fixture gateway serves `GET /api/monitoring` on the same origin. It reads
PostgreSQL run counts, per-source state and recent executions. It selects no raw
diagnostics and never counts a fixture as an enabled or qualified real source.
Freshness is based on the last server-recorded successful check. Process start
is available. An independent heartbeat or public snapshot publication record
does not exist in this fixture path. The endpoint and website have been tested
against an isolated PostgreSQL fixture, including actual browser screenshots.

The running Railway soak was not replaced. Its deployed image exposes only its
existing routes, and Railway SSH requires a registered key. The latest read-only
Railway log sample for deployment `6c030888-8ea2-4c60-96b2-eaf8ef82798c` at
2026-11-28T11:40:40.238Z showed 17 persisted checks, 3 events, 0 confirmed
availabilities and health/home/V0 HTTP 200. This evidence was observed through
Railway logs, not through the new Monitoring Center. It does not establish
completion of the uninterrupted 24-hour soak.

A separate protected HTTPS deployment is still blocked by Trial provisioning:
the existing project is at its service quota, the second project rejected an
empty app, and the running private Worker must not be replaced during the
observation window. Deploy the integrated candidate to the existing private
fixture Worker after the window and with approval for the cutover. Validate
the operational endpoint and verify the existing persistent database remains
attached. No public domain is required for the private check.
