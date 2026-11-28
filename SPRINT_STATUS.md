# AHI V1.0 Beta sprint status

Target: 2026-11-30. Evidence snapshot: 2026-11-28. This is development, not production.

| Task | Owner | Status | Evidence | Blocker | Next action |
| --- | --- | --- | --- | --- | --- |
| Integration baseline | Core Technology Lead | Remote verified | `161fe92952cfe896b380c91ea1862d8398fc574c`, PR #8 merged into `feature/v1.1-monitoring-first` | Local worktrees not inspected here | Integrate exact heads in isolated staging |
| A: monitoring and data | Data/Monitoring Engineering (proposed) | Draft implementation exists | PR #10 `b6536fe4083c6662a8c2006116173d5684e2b7d6`; Actions 46107677513 success | No qualified live sources; Xior browser budget unverified | Obtain scoped read/republication authorization; private pilot |
| B: website and GIS | Frontend/UX Engineering (proposed) | Portal navigation implementation on this branch; tests added, not executed here | Public Alerts route, default-off HTTPS portal configuration, three locales, regression assertions | Actual approved portal URL, browser QA | Run CI and browser suite; configure approved portal only after activation |
| C: email and infrastructure | Core Engineering (proposed) | Draft implementation exists | PR #9 `24fbde2211985cf1a924da38ea538dbc8d8c401d`; Actions 46107276671 success | Runtime DB isolation, TLS hosting, mail secrets, budgets, approvals | Integrate; private staging and approved end-to-end test |
| Independent QA | Review/QA and Antigravity (proposed) | Pending | Existing repository tests and browser acceptance suite | Integrated staging unavailable | Run regression, mobile, failure, unsubscribe and rollback checks |
| Public release | Founder | Blocked | Source and mail gates remain closed | Two qualified live sources, real email, monitoring evidence, explicit approval | Closed Beta if any gate remains unmet |

## Configuration
Public builds may use `WEBSITE_SUBSCRIPTIONS_URL=https://<approved-host>/subscriptions` only after review of the actual HTTPS portal. No default URL, secrets, verification claims, or requests to the portal until the visitor chooses the link. Unset this variable to return to the unavailable state. The website never sends email directly.

## Release boundary
No new paid resource, production migration, provider collection, real mail, or deployment is authorized by this branch. PRs #9 and #10 remain separate drafts pending explicit approval. Owners are proposed roles, not actual agent assignments. Do not publish synthetic fixtures. Revert the website commit to roll back; keep the existing deployment and production state unchanged.
