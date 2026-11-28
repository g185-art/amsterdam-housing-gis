# AHI V1.0 Beta sprint status

Target: 2026-11-30. Evidence snapshot: 2026-11-28. This is a local integration candidate, not a public release.

| Workstream | Owner | Status | Evidence | Blocker | Next action |
| --- | --- | --- | --- | --- | --- |
| A — Monitoring and data | Winston (cloud controls), Ke (source qualification) | Cloud safeguards integrated in candidate; real collection OFF | PR #10 `b6536fe4083c6662a8c2006116173d5684e2b7d6`; successful Actions run `46107677513`; combined offline regression passed | No source-specific automated-access and republication approval; no independently verified live source | Ke identifies one permitted source and supplies evidence; founder approves exact target, URL, frequency and request budget before any live request |
| B — Website and GIS | Wang (UX/product review); Winston (current integration) | Portal CTA integrated locally; verification state is explicit; portal supports EN/zh-CN/NL | PR #11 `a6d2e5fcce9d5ece23711c1abaf3eee9451f9689`; ten browser acceptance groups passed; offline portal/API regressions pass | No approved live portal URL; no deployment authorization; Wang's visual/product sign-off pending | Review candidate; keep portal default-off until HTTPS portal is provisioned and explicitly approved |
| C — Email and infrastructure | Winston | PostgreSQL outbox/API integrated locally and default-off; no live email sent | PR #9 `24fbde2211985cf1a924da38ea538dbc8d8c401d`; successful Actions run `46107276671`; combined offline regression passed | Real cloud sending, approved test recipient, HTTPS/runtime provisioning and operational budgets not verified | After review, do private staging and one explicitly approved test-address delivery |
| Integration and QA | Winston / Review & QA | Local candidate assembled from PR #9 + #10 + PR #11 changes; regression, email portal, and browser checks passed | Base `161fe92952cfe896b380c91ea1862d8398fc574c`; candidate branch `sprint/v1-beta-integration-candidate`; full `scripts/test.mjs` exit 0 (Node, Agent, GIS); `tests/website-browser.mjs` passed all ten groups; portal/API/relay tests 16/16; independent portal fix review APPROVE | Candidate is not pushed or merged; PRs #9/#10/#11 remain Draft | Obtain Wang/Ke sign-off, then founder reviews integration before any remote update |
| Public Beta | Founder | BLOCKED; do not describe as a live-monitoring beta | Public release requires two authorized, independently verified live sources, persistent cloud observations, real email acceptance, soak evidence and explicit release approval | Gate C and public release approval remain absent | Ship only a clearly labeled Closed Beta if the founder approves the release surface; otherwise keep current E1 site unchanged |

## Safety state

- `QUALIFIED_CLOUD_TARGETS` remains empty and the scheduled monitor defaults to zero targets.
- No provider pages were contacted; no real email, payment or application was sent.
- PR #9/#10/#11 remain separate Draft PRs in GitHub. This local candidate does not merge them into the shared branch.
- No production deployment, Cloudflare/Neon configuration change, new paid resource or secret was created.
- Public Website and current E1 deployment remain unchanged.

## Candidate rollback

Discard the local `sprint/v1-beta-integration-candidate` branch or reset its unmerged changes after review. No production rollback is needed because nothing was deployed.
