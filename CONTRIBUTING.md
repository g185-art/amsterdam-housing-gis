# Contributing to AHI

Start with a public issue describing the behaviour, expected result and a minimal synthetic example. Send sensitive reports privately as described in [SECURITY.md](SECURITY.md).

Until contributor permissions are settled, please discuss substantive changes before submitting code. Identify authors and external sources, and include the applicable licence for any third-party material. Do not assume a contribution changes the licence of earlier work.

Use a feature branch. Keep V0 identifiers stable, translate interface changes in all three languages and write fixtures by hand. Never commit provider page dumps, copied FAQs, cookies, browser profiles, user histories or credentials. Do not bypass access challenges, automate applications or exercise live providers in tests.

Run `node scripts/test.mjs` with Python 3 installed. For UI changes, follow the [browser checks](docs/academic-release.md). Explain the impact on data, privacy and permissions in the pull request.
