# Next team sprint — Public Beta foundation handoff

Base: `feature/wg-public-beta-foundation`, based on integration navigation commit
`90daca4c83c855077562c7f8152324835bb5f7ca`. Review before merging; main is unchanged.

## Wang — public website

Consume the frozen V0 snapshot through the existing website client; do not import
collectors or create identities. Verify the static artifact on the selected host,
direct building routes, mobile and three languages. Preserve browsing during API
failure and keep Live Status distinct from the local Monitor Console. Report contract
gaps centrally. Acceptance: static and configured API modes work, unknown/error is
never rendered as zero availability, no extension or private-file dependency.

## Ke — validation and source reliability

Continue official evidence for the five existing targets. Separate factual housing
validation from deployment qualification. Deliver dated sources, room-type/native-ID
mapping and positive/empty/failure comparisons via the existing validation model.
Do not manufacture missing fields or past history. Acceptance: every proposed
verification change has traceable official evidence; parser gaps are identified rather
than masked by frontend data. No new providers in this release.

## Winston — cloud/core integration

Review and merge this foundation only after CI/review. Provision hosting/database/HTTPS
only when authorized. Validate the existing worker in its actual deployment environment,
record continuous-run evidence and qualify targets conservatively. Review the local
Email-to-backend migration requirements before exposing subscriptions publicly. Preserve
history IDs, deduplication and FIFO. Run consumer, database, notification and website
regressions before integration. WhatsApp remains deferred.

## Current acceptance boundary

The read API, safe public build and CI configuration are implemented and locally tested.
A deployed URL, GitHub CI success, 24/7 trustworthy collection and cloud Email delivery
are not yet demonstrated. Do not advertise those capabilities as complete. The local
Email flow previously received manual inbox confirmation and is preserved by regression;
this sprint does not send another real email.
