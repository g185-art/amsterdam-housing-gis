当前 Atlas：2026-09-23 PDOK 原始响应与配套 `.request.json` 保存查询 URL；`provider-evidence/2026-09-23-registry-review.json` 保存官方来源事实摘要。完整说明见 ../../docs/atlas-sources.md。早期 2026-09-14 文件保留用于历史追溯。

# Public source evidence

`pdok/domain-2026-09-14.json` and `pdok/campus-2026-09-14.json` are copied unchanged from the repository's previously saved `work/gis/*-pdok.json` responses. They are public address records, not tenant information. No new geocoding request was made for the 2026-09-23 data-foundation task.

Original request service: `https://api.pdok.nl/bzk/locatieserver/search/v3_1/free`.
Queries used `q=1105AW 5` or `q=1112XJ 6002`, `fq=type:adres`, `rows=5`. Responses include fuzzy alternatives; only the exact street/number/postcode/city match supplies the curated coordinate. Do not automatically use the first result for future addresses.

| id | Verified provider contact address | Exact PDOK record | WGS84 longitude, latitude |
|---|---|---|---|
| domain-south-east | Markelerbergpad 5, 1105 AW Amsterdam | adr-5498f5e49a872d38927b2e597b8e9cc1 | 4.9578199, 52.2977721 |
| campus-diemen | Dalsteindreef 6002, 1112 XJ Diemen | adr-e068222fa3706ab8ca02f1b891f4430f | 4.95737819, 52.32943687 |

Address evidence recorded in the repository on 2026-09-14:
- https://www.thisisourdomain.nl/amsterdam-south-east/contact
- https://www.ourcampus.nl/en/contact
- `outputs/Amsterdam-Housing-Watch/gis/properties.js` (previous prototype's verified registry).

The coordinates are BAG address reference points for property/contact locations. They do not locate individual units or imply that all rooms in the development are student-only or available. Repository verification date is preserved; no claim of a new 2026-09-23 provider/address recheck.

## Publication boundary

The September 2026 audit directory retains only dated summary counts and source links. Captured pages, provider scripts and FAQ text are excluded. The optional profile extractor reads separately authorised material from ignored `work/private-captures/` and writes private evidence there. Do not point it at test examples or use filesystem timestamps to claim a new source check. The public build uses the committed catalog.
