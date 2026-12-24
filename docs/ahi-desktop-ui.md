# AHI desktop UI

The entry point is `outputs/Amsterdam-Housing-Watch/index.html`. Start the local preview with `node scripts/serve-gis.mjs`. Open http://127.0.0.1:8765/ for Explore. Select a photo or pin to locate a building, its title to open details, or a map marker to bring its card into view. The overflow menu includes the observation feed at `#/listings`. Extension-only consoles are excluded from public navigation.

## Presentation and data

- AHI-01 integrates header, tokens in `navigation.css`, website components in `website/site.css`, language keys in `website/messages.js` and presentation rules in `website/presentation.js`. The three Amsterdam crosses, Inter wordmark and orange selection outlines follow the approved desktop design.
- AHI-02 provides a local Leaflet overview, labelled building markers and an optional PDOK layer. A missing point remains searchable. A missing basemap leaves the directory usable.
- AHI-03 covers the local dashboard, alerts, history, GIS, validation and popup. The legacy translation catalog is under `i18n`. Provider names, historic evidence and source text retain their original language.
- AHI-04 independently reviewed price and vacancy semantics, history filters, map fallback and three-language layout. Regression tests use synthetic observations only.
- Directory filters search buildings. A fresh verified offer supplies its own room and rent on the card and map. When filters use catalog data, the card explains that an actual offer can differ. Negative status requires explicit fresh observations and applies only to the checked rows. No historical record establishes a current vacancy.
- Changes to packaging copy the same static assets to the web build and extension. No changes to V0, providers, GIS records, validation decisions, scheduling or stored schemas.

## Media and provenance

- Photos are keyed by building ID in `website/property-photos.js`. Canvas Diemen, Java Eiland, Sloten and Brinktoren have labelled AI illustrations. These approximate the façade and may differ in details, dimensions or entrances. The photo credits and dates identify the references. Panoramax adaptations retain CC BY-SA 4.0. Brinktoren uses a CC0 construction reference. Other covers use street-level photos including [Amsterdam municipal panoramas](https://data.overheid.nl/dataset/jtwywakh0dstkg) (CC BY 4.0). The 2025 [PDOK orthophotos](https://www.pdok.nl/-/luchtfoto-2025-nu-beschikbaar-bij-pdok) (CC BY 4.0, 2025_orthoHR) show the address surroundings, 220 × 165 m, or 380 × 285 m around the shared Diemen reception. Zuidas uses Rob Oo’s [Ravel Residence façade](https://commons.wikimedia.org/wiki/File:2023-04-04_Easter_Eggs.jpg) (CC BY 2.0). Directory and detail layouts preserve the whole frame. Aerial and façade details appear only as supplementary photos. Brinktoren was photographed during construction.
- Inter variable Latin from @fontsource-variable/inter 5.3.2 ships with the SIL Open Font License in `website/inter-license.txt`.
- The static overview in `website/amsterdam-base.png` is a 3150 × 2700 cartographic rendering of © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL. The [2026-08-12 export](https://github.com/EgehanYaglici/osm-etl-amsterdam/tree/a82e394b999ede402a176566dd8db0386b30f7ac/outputs/exports) supplies water, parks and roads_drive GeoJSON. The rendering uses EPSG:28992 reprojected to EPSG:3857, the bounds in map.js, white roads, blue water and green parks. Road coverage outside central Amsterdam is partial, particularly Diemen and Zuidoost. Labels use [GeoNames](https://www.geonames.org/) via [cities.json](https://github.com/lutangar/cities.json) 1.1.67 under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), with district names shortened. PDOK and Kadaster attribution appears on the street layer.

## Verification

Run `node scripts/test.mjs`, then `node tests/website-browser.mjs`. With the local preview running, run `node tests/ahi-desktop-browser.mjs` for four desktop sizes and English, Simplified Chinese and Dutch. Set CHROMIUM_PATH for a system browser and AHI_SHOTS to override the screenshot directory. Live provider monitoring, subscription delivery, live PDOK availability and production services remain outside this offline run.
