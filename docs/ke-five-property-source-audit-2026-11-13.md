# Five-property official-source audit — 2026-11-13

This is a manual review of the five agreed properties, not an automated crawl and not a live-vacancy guarantee. Values below were read from the linked official pages on 2026-11-13. A provider's “Available now” or “Check availability” label is a page-level signal; without a returned unit/listing and a trustworthy current timestamp it is not proof that a specific unit can be booked.

## Summary

| Property | Directly evidenced in current official page | Availability result | Important unknowns / conflicts |
|---|---|---|---|
| OurDomain Amsterdam South East | Current advertised room-type names, base rents, service-cost ranges and “for whom” audiences for 10 categories. The provider describes furnished and unfurnished homes and several audiences. | Most cards link to “Check Availability”; one card may expose “Available Now” in the booking flow. Treat a CTA as an advertisement signal, not a confirmed unit. | Current marketing page does not give per-type area, capacity, private bathroom/kitchen or native unit IDs. Do not infer occupancy from bedroom count. |
| OurDomain Amsterdam Diemen | Current page lists Studios (€1,090–1,228 base; €200–270 service), 1 Bedroom Loft (€1,400; €248–361), Superior Studio (€1,058.95; €192), furnished 1 Bedroom Apartment (€1,400; €280–380), unfurnished 1 Bedroom Apartment (€1,060; €248–361), Superior Plus Studio (€1,090; €290–361), Executive Studio (€1,100; €320–380). | Conflicting page signals: the Studios card says “Available Now”, while the page also ends with “No apartments available.” No specific unit is confirmed. | The page's broad “Studios” card cannot be safely mapped to each existing native type ID. Room areas, capacity and private bathroom/kitchen are not listed on this page. |
| Student Experience Amsterdam Minervahaven | Six types and prices: Essential €1,750; Signature €1,799; Prestige €1,849; Core €1,550; Core Flex €1,899; Prestige Plus €2,099. Published area ranges: Essential/Core/Core Flex 20–22 m²; Signature 20.5–26 m²; Prestige 21–30 m²; Prestige Plus 43.2–45 m². Provider says studios are furnished and have a private bathroom and kitchen. | “Check availability” is offered; no specific current unit was confirmed. | Capacity and a maximum rent are not stated in the checked listing. The site's general eligibility/lease terms should be shown with their source, not inferred from a room name. |
| Xior Karspeldreef | Comfy: 21 m², furnished, private bath and full kitchen, from €932/month. Comfy (2 pers): 30 m², two occupants, furnished, private bath/kitchen, from €932. Deluxe (2 pers): 54 m², two occupants, furnished, private bath/kitchen, from €1,035. | “Check Availability”; no specific current unit was confirmed. | No upper rent bound. The page does not state the occupancy limit for Comfy (21 m²), so keep it unknown. |
| Xior Naritaweg | Comfy/Furnished: 26 m², €1,344 from; Comfy/Unfurnished: 26 m², €1,344 from; Deluxe/Furnished: 29 m², €1,343 from; Deluxe/Unfurnished: 27 m², €1,337 from. All shown as private rooms with a private bathroom and full kitchen; furnished variants are explicitly furnished. | “Check Availability”; no specific current unit was confirmed. | No maximum occupancy or upper rent bound is stated. |

## Field coverage guidance

- Keep factual room type, base rent, rent basis, area, furnishings and private facilities separate from live availability.
- “From” prices are lower bounds; do not copy them into a closed min–max range.
- Service-cost ranges are separate from base rent. Preserve the provider's displayed range and avoid recomputing totals.
- Use unknown/null for capacity, area or facilities when the checked official page does not provide that fact. Do not infer capacity from “Studio”, “Private”, bedroom count, or a marketing image.
- Retain a source URL and source_checked_at with each set of facts. A manual page review is not evidence of an automated monitor success.

## Official sources

- [OurDomain Amsterdam South East](https://www.thisisourdomain.nl/amsterdam-south-east/home)
- [OurDomain Amsterdam Diemen apartments](https://www.thisisourdomain.nl/amsterdam-diemen/apartments-studios)
- [Student Experience Minervahaven](https://studentexperience.com/student-housing/amsterdam/minervahaven/)
- [Xior Karspeldreef](https://www.xiorstudenthousing.eu/netherlands/amsterdam/karspeldreef-student-accommodation/)
- [Xior Naritaweg](https://www.xiorstudenthousing.eu/netherlands/amsterdam/naritaweg-student-accommodation/)

## Scope limit

This audit records page-visible information only. It does not access booking accounts, submit applications, bypass bot checks, call provider APIs, or establish permission to automate collection or republish source data. Availability can change after this check.
