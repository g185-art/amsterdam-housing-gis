# Step 3: Housing application information

The website reads a curated, static module indexed by the five existing canonical
`building_id` values. It is independent of V0, which still owns availability,
monitor status, live room types, listings and history. The public build includes
the module through its existing asset allowlist. There is no application API,
form, tracking, account, payment or provider automation.

Each building has ten guidance fields. A field has `status`, `sources` (exact
official HTTPS pages), `checked` (UTC review date), and either localized `text`
(EN, zh-CN, NL) or an official `url`. A verified field becomes stale after 90
days; a field already needing review stays in review. An unknown field has no
value, evidence or claimed verification date. “Verified” means the provider
published the stated information; it does not establish legal enforceability,
the user's eligibility or current inventory. Before changing a fact, open the
official page, check the specific category and update only that field's evidence
and date. Preserve conflicting sources and use manual review when they disagree.

| Building | Official evidence | Unresolved |
|---|---|---|
| South East | [Project](https://www.thisisourdomain.nl/amsterdam-south-east/home), [FAQ](https://www.thisisourdomain.nl/amsterdam-south-east/faq), [criteria](https://www.thisisourdomain.nl/nl/amsterdam-south-east-zuidoost/criteria), [Standard Studio](https://www.thisisourdomain.nl/amsterdam-south-east-apartments/standard-studio), [official catalogue](https://www.thisisourdomain.nl/book-now) | Refund exception wording conflicts; other unit-specific upfront costs and actual offer terms need review. |
| Diemen | [FAQ](https://www.thisisourdomain.nl/amsterdam-diemen/faq), [criteria](https://www.thisisourdomain.nl/amsterdam-diemen/criteria), [official catalogue](https://www.thisisourdomain.nl/book-now) | Student Superior Studio eligibility differs across pages; scope of legacy waiting-list exception and other upfront charges not confirmed. |
| Minervahaven | [Project](https://studentexperience.com/student-housing/amsterdam/minervahaven), [booking](https://studentexperience.com/studios?locationId=2&los=shortstay), [FAQ](https://studentexperience.com/faq/amsterdam-minervahaven), [price schedule](https://studentexperience.com/studios-minervahaven) | Confirm current intake, stay-specific pricing and individual cancellation terms in the exact offer. |
| Karspeldreef | [Residence and embedded booking/FAQ](https://www.xiorstudenthousing.eu/netherlands/amsterdam/karspeldreef-student-accommodation/) | Booking fee refund terms, allocation policy and other one-time charges not confirmed. |
| Naritaweg | [Residence and embedded booking/FAQ](https://www.xiorstudenthousing.eu/netherlands/amsterdam/naritaweg-student-accommodation/) | Booking fee refund terms, allocation policy and other one-time charges not confirmed. |

For Step 4, resolve the manual-review fields with the provider and recheck offer
terms before presenting any exact amount as payable. OurDomain's Diemen criteria
explicitly prohibit bots completing or submitting applications. This guidance
does not grant permission to automate on any provider.
