# Privacy and storage

**Website.** AHI does not require a housing account to browse. The website can store language, filters and an optional assistant checklist/preferences in the browser. Clear site data in browser settings to remove these preferences. A site reset does not delete extension storage.

**Device extension.** When enabled, the extension checks selected official pages and stores results, preferences, changes and notification state in its browser profile. Daily history rotation uses Amsterdam dates and can retain last-known state for change detection. It is not a complete erasure mechanism. A connected site in that profile can receive a read-only status summary. Stop monitoring and disable sharing in the extension. Back up any wanted records before clearing extension data or uninstalling. Delete exported files separately.

**Network.** The hosted site uses Cloudflare. Loading the street layer contacts PDOK. Provider links and optional local monitoring contact the selected providers, who may receive IP addresses, browser metadata and session cookies under their own policies. AHI does not set retention periods for external services. The academic build omits the extension ZIP and ignores browser pairing messages.

**Safety.** Do not enter identification documents, bank details or passwords into AHI. Apply and pay only through verified official channels. Report privacy concerns through [SECURITY.md](../SECURITY.md). No contact details should be posted in public issues.

**Homepage views.** The hosted homepage requests a single increment on opening or refreshing. The counter stores one running total and does not store IPs, cookies, visit times, identifiers or browsing histories. Network processing by the host still applies. Changing filters, language or in-page routes does not count. This is a page view counter, not a measure of unique people. Blocked requests, automation and network failures can affect accuracy. Counts begin at deployment.
