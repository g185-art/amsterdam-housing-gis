# Application Assistant V1

The website adds a single hash route, `#/application`, and a link from each of
the five supported building details. Choose buildings, set optional budgets and
a move-in date, prepare each checklist, then save locally. The detail-page link
preselects a building in the draft; it does not save anything. Open the official
provider page and complete all steps there yourself.

The state module validates and stores one record per website origin in
`housing.application-assistant`: `version: 1`, `mode`, `maxRentEur`,
`maxFeeEur`, `moveIn`, and `targets`. Each target is keyed by its canonical
building ID and contains `roomTypeId`, `completed`, and `progress`. Optional
values are null; budgets are EUR with up to two decimal places (rent €1–€20,000
and fee €0–€10,000). The room preference is selected only from sourced catalog
identifiers, never treated as live inventory. Unknown targets and stale room IDs
are removed on recovery. Invalid stored data falls back safely with a notice;
a newer schema requires explicit reset before saving. Edits, including checklist
and progress changes, persist only when Save is pressed. Reset clears this tool's
local record. Storage errors are displayed without claiming a save succeeded.

Checked items and progress are user reports, including submitted and response.
They establish neither eligibility nor reservation. Progress can be corrected
by selecting an earlier state. Opening a provider link does not set progress.
The assistant displays Step 3 field evidence, checked dates, and uncertainty,
and links to the official property page when there is no field-specific source.
Fee limits are personal planning notes and never compared to uncertain terms,
treated as payment consent, or sent to a provider. The assistant works with the
static catalog when live V0 is unavailable.

No account, synchronization, analytics, personal identifiers, documents,
credentials, payments, or provider automation are involved. Browser storage is
per origin/profile; clearing it loses progress. OurDomain Diemen prohibits bots
from completing or submitting applications. Manual submission is the supported
path for all five buildings. Notify-only and automation-interest modes save
preferences only; neither triggers an alert, provider request, or application.

For Step 5, retain the V0 boundary and do not use this record as legal consent
or a server subscription. If authorized capabilities are introduced, add a
separate opt-in and a per-provider permission review, revalidate official terms,
and use a versioned migration only if the local schema needs to change.
