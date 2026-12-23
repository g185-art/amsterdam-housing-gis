# Internal Alpha 0.1 · rehearsal only

## What to run

Use Node 24 for private SQLite rehearsal and the same Playwright Chromium installation as [the desktop runbook](cloud-computer-snapshot.md). Run from the repository root inside a graphical session. Install dependencies with `pnpm install --frozen-lockfile` and the matching browser with `pnpm exec playwright install chromium` if missing. The browser rehearsal requires OpenSSL and a writable /private/tmp on macOS. Keep 8766 and 8843 free. Do not point any public deployment at this rehearsal.

1. Run `node --test tests/alpha-alerts.test.mjs` and `node tests/legacy/background-tests.mjs` for offline behavior.
2. Run `node tests/acceptance/extension-snapshot-browser.mjs --alpha`. A disposable copy accepts three synthetic report cycles for South East and Diemen. The dedicated profile blocks real source traffic. No production parser or authorization is changed. Check both PASS lines and exit 0. The test trusts only its ephemeral certificate for the localhost API.
3. Inspect only the simulated message and V0 output in the reported temporary directory. Keep the profile, key, verification file and state private. Discard that test directory after review. Never reuse test data as a public snapshot.
4. Run `node tests/website-browser.mjs` for the separate website regression and `node scripts/test.mjs` for the standard suite. Set GIS_PYTHON to a working Python 3 if necessary.

## Manual private exercise

Use a separate test desktop, dedicated user and private directory (0700) outside the website, repo and public snapshot tree. Set AHI_ALPHA_STATE to its absolute path only on the receiver. Supply localhost.crt and localhost.key (0600) for localhost from a trusted development issuer. Never disable TLS checks. Configure SNAPSHOT_EXTENSION_ID and HOUSING_SNAPSHOT_FILE per the desktop runbook and run `node scripts/snapshot-service.mjs`. The extra service listens only on 127.0.0.1:8843. Omitting AHI_ALPHA_STATE restores snapshot-only mode. SIGTERM stops both listeners. Use a single writer and a separate profile per environment.

* In the extension dashboard expand each building, enable or pause notifications, and choose room types. No room selection means all. Save settings. This changes notifications only. Existing monitoring continues. Reload after the first successful observation to refresh the room list.
* Open https://localhost:8843/subscriptions on that computer. Use only an @example.invalid address. Open the latest verification.txt link privately, select a building and optional rooms, then save. The link expires after 15 minutes and works once. Request another link for a new session. Check pause, resume and unsubscribe. Xior remains visible but disabled pending adequate evidence.
* Simulated deliveries appear as paired JSON and unaddressed EML previews in simulated-outbox (latest 100 pairs). Use a fresh private directory with Node 24 for the embedded SQLite queue. Existing state.json directories retain the JSON store. Never mix stores. They never go to Resend. The single verification file is for one tester at a time. Rotate private test directories between runs. To revert, stop the receiver, remove the optional variable and restart. Restore a stopped profile and matching snapshot together if reverting the build.

## Implementation and limits

The extension records observations first. It exports immediately after reports and retries via its periodic alarm. It replays the latest durable availability event per listing with the latest V0 state. The private consumer validates identity and time, filters by canonical room ID and deduplicates by subscription and opening. The public snapshot strips history. A pending job expires within 180 seconds of the original evidence. Closed opportunities are dropped, unknown evidence waits, ambiguous delivery results remain uncertain. This is current-opportunity reconciliation. It cannot reconstruct every short-lived opening during an outage. No independent cloud history archive exists.

The simulation reuses SubscriptionStore, its HTTPS management API and the existing history reducer. Its private queue uses the subscription transaction, separate from the legacy PostgreSQL outbox. The legacy path lacks canonical room evidence and skips filtered subscriptions. Do not run duplicate collectors. Origin alone is insufficient against a hostile local process. Before live delivery, bind authenticated extension evidence to the existing production outbox with budget checks, provenance and recipient revalidation. Verify invite access, successful provider receipt and inbox delivery separately. No production send capability is enabled by this rehearsal.

## Solo operation

No hosted database or email account is required for private rehearsal. Use the same installed Chromium and a current Node 24 runtime. The built-in node:sqlite module keeps the existing subscription transaction model in one local row. This suits a single maintenance process. It does not provide multi-host replication. A pre-existing JSON profile continues with the file adapter. If both state formats exist startup stops. To back up, stop the receiver and copy the entire private directory to encrypted storage. Restore into an empty directory with restricted permissions. Never commit this directory.

The simulation consumes only @example.invalid verification requests. Open the generated .eml in a local reader to inspect the subject, observation time and official link. There is no recipient header and no SMTP submission. A simulated receipt is never a delivery guarantee. Reserve simulated-outbox exclusively for generated previews. Real verification and cross-device notifications require a separately authorized delivery service. Keep the provider path disabled if free capacity cannot be guaranteed. Browser alerts remain usable locally while Chromium is awake and online.

Run `housingctl status` with AHI_ALPHA_STATE set in snapshot.env, or run `node deploy/cloud-computer/alpha-status.mjs` with that directory exported. An unhealthy source returns a nonzero exit status. Compare distinct checks, valid checks, last valid time and max gap per building. An observed-check count cannot prove scheduled uptime. Reexports, missing results and stale data must not be counted as fresh checks. The private database contains no full history. Use a fresh state directory for each isolated test campaign.

For the portal layout test run `node tests/acceptance/solo-portal.mjs` with CHROMIUM_PATH set to the existing Playwright Chromium executable. This exercises 320px layout with mocked responses. Use the separate extension test above for loopback TLS and SQLite. Do not expose either private port or connect a public site to the simulation.

## Integration checkpoint

Local base 8de553f and fetched b801941 have identical trees. Remote sprint/unified-closed-beta 1741af4 differs from that base only in AGENTS.md. The histories diverge at 351e697. PRs 9 and 10 are ancestors of the local candidate. PRs 11 and 12 have independent commits. Review overlapping changes before any merge. Do not replace the remote instructions with local ones.

Winston now owns integration, delivery evidence, website, mobile flows, building identities and source validation independently. Begin with OurDomain South East and Diemen. Then verify Minervahaven and both Xior buildings. Track each source independently. Record successful vs expected checks, interruptions, duplicates and elapsed times to detection, dispatch and receipt. The proposed 72-hour and 95% targets remain provisional. Ubuntu login/reboot, public HTTPS isolation, multiple live cycles and real opening delivery remain outstanding.
