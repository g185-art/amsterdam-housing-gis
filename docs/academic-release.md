# Amsterdam Housing Intelligence — Academic Portfolio Release

**Academic portfolio v1.** [Public website](https://amsterdam-housing-intelligence.housing-watch.workers.dev/) · [Project repository](https://github.com/g185-art/amsterdam-housing-gis)

AHI helps students compare accommodation costs and locations across Amsterdam. This edition presents 18 directory entries in three languages. It excludes automatic provider access, the downloadable extension and the local monitoring feed. The independently deployed public website can differ from this edition.

## Walkthrough

1. Use the [README setup](../README.md#try-the-academic-build). No keys are needed.
2. Open the [directory and GIS map](../screenshots/homepage.png), sort by price, search for Diemen and compare two residences sharing a reception address.
3. Inspect room types and reference costs. Check the [project notice](../screenshots/disclaimer.png) via the three-dot menu.
4. The [monitor](../screenshots/monitoring.png) and [history](../screenshots/history.png) demonstrate the disconnected state. No sample vacancy is presented as current stock.
5. For parser validation, run `node --test tests/live-accuracy.test.mjs tests/student-experience.test.mjs tests/cloud.test.mjs`. These tests use synthetic page contracts. The extension-only validation console is excluded from the public site.

## Technical record

[Architecture diagram](architecture.md) · [Data and permissions](data-sources.md) · [Observation rules](data-methodology.md) · [Contributors](team-contributions.md) · [Known limitations](limitations.md) · [Audit](publication-audit.md)

The local run of `node scripts/test.mjs` passed 272 Node test cases across four suites, additional legacy checks, 30 Python tests and GIS consistency checks. Python 3 is required. Set GIS_PYTHON to a working interpreter if the system launcher is unavailable.

Build the portfolio **after** test suites that regenerate the website. With the preview running and Playwright Chromium installed, run `node tests/portfolio-browser.mjs` in a second terminal. Add `--screenshots` to refresh the walkthrough. Browser checks cover 18 cards, three notice translations, disabled monitoring, absent ZIP and a closed lead endpoint. They do not establish live availability, continuous monitoring, production deployment or hosted CI.

## Publication status

Original code is available under [PolyForm Noncommercial 1.0.0](../LICENSE). See the [scope of consent](licensing/consent.md) and [asset credits](third-party-licenses.md).

## Hosted site after the release

For the hosted site build with `node scripts/build-edge.mjs --portfolio --local-status`. This adds opt-in read-only display from an existing extension in the same profile. It keeps the download and local lead endpoint disabled. To test without contacting providers, start `node scripts/preview.mjs` and run `node tests/site-link-browser.mjs --linked-portfolio` in a second terminal. The original release tag and offline build remain unchanged.
