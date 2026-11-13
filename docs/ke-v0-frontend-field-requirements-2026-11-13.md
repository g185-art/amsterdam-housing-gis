# V0 fields needed by Frontend & UX — Ke handoff — 2026-11-13

This is a requirements note for Wang and the integration owner. It does not change V0 or the website schema.

The frontend should consume the existing read-only V0 client and present each source field without flattening uncertainty:

- **Availability result:** available, unavailable, unknown; include evidence level and source timestamp. “Unknown” must not be displayed as unavailable.
- **Freshness:** last attempted check, last successful check, source observation time, and the configured freshness threshold or stale flag. These timestamps are not interchangeable.
- **Failure state:** disconnected/offline, timeout, HTTP/access failure, parse failure, partial coverage and valid empty result must remain distinguishable.
- **Listing identity:** stable building and room-type IDs, and provider unit/listing ID only when the source actually supplies it. Room-type advertisement is not a unit.
- **Source evidence:** official URL, provider, checked time, evidence kind (page card, room type, unit), and a short reason for unknown/conflict.
- **History:** only real, deduplicated observed transitions; retries and unchanged polling do not create vacancy events.

For the user's A/B model, preserve the raw A (monitor) and B (official-page) observations and compute a display status without inventing a backend contract: both explicitly report absent → unavailable; both provide qualifying fresh positive evidence → available; one-sided/disagreeing evidence → “check availability”; suspected but incomplete/uncorroborated evidence → “need evidence”. Final mapping and names must be agreed with the V0 owner before UI implementation.

Current V0 contract remains the source of truth. If a field is missing, document the request and coordinate with Ke and the project lead instead of adding a second schema. No screenshots or static catalog labels should be presented as live availability.
