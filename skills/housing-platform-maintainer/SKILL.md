---
name: housing-platform-maintainer
description: Maintain this Amsterdam housing monitor, provider integrations, alerts, GIS and observation history without breaking existing behavior. Use when changing this repository.
---

Monitoring is the primary product. GIS and historical analysis support it; users apply on official provider websites.

1. Locate the relevant subsystem with targeted search. Inspect its callers, persisted fields and tests before editing. Avoid unrelated exploration or cleanup.
2. Keep provider parsing in adapters and product/provider capabilities in the canonical provider registry. Never advertise unsupported monitoring as working.
3. Preserve stored identifiers, history, adapters and GIS. Prefer optional schema additions. Explain migrations before destructive changes.
4. Never invent rent, coordinates, availability or eligibility. Represent unknown and stale facts explicitly. Keep exact official source links where known; label general sources honestly.
5. Do not collect application credentials, identity documents or unnecessary tenant details. Provide eligibility guidance, preparation checklists and official links instead.
6. Keep notifications separate from parsing. Unconfigured channels must never appear enabled or delivered. Do not send external messages without authorization.
7. Use centralized translation keys. Keep names, addresses, URLs and identifiers canonical.
8. Real-source acquisition is governed only by the root ACQUISITION_POLICY.md. While its status is PENDING HUMAN AUTHORSHIP, real collection stays off. Do not add an Agent-created approval workflow. Preserve privacy, access-denial handling, data authenticity and private/public isolation.
9. Make incremental fixes, run targeted tests for each changed boundary, and run broad regression verification once near completion. Report actual evidence and remaining limitations; never infer live operation from fixture tests.
