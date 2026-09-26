# Wang: Housing Data Contract V0

V0 is the frozen, read-only consumer interface for one retained local monitor/history
stream. It separates building geography, room-type identity, listing observations,
operational trust and recorded changes. It is not a booking API.

Read `docs/data-contract-v0.md` first. Import only the public client:

```js
import {readV0} from './model/v0-client.js'; // from pages in the extension root

try {
  const data = await readV0();
  if (data.contractVersion !== '0') throw new Error('Unsupported data version');
  const buildingById = new Map(data.buildings.map(b => [b.building_id, b]));
  const available = data.listings.filter(l => l.current_available);
  // Render data.monitorStatus, data.roomTypes and data.history as needed.
} catch (error) {
  // Show data unavailable/retry. A failed read is not “zero available homes”.
}
```

Exact return keys: `contractVersion`, `buildings`, `monitorStatus`, `roomTypes`,
`listings`, `history`. Full illustrative output: `docs/read-v0-example.json`.
It is synthetic; never use it as real fallback inventory.

Reload the updated extension once. Call from its GIS/dashboard/history pages or
trusted localhost GIS/dashboard pages on port 8765 in the same Chrome profile.
No installed/connected extension: readV0 rejects. An intentionally stopped engine
returns OFFLINE statuses. Calling readV0 never starts monitoring or writes storage.

Do **not** import provider adapters, config.js, the reducer, monitoring diagnostics,
Chrome storage keys, v0-service.js or v0-projection.js into frontend features. Do
not manufacture IDs or translate canonical IDs/URLs. Optional validation imports
from model/data-contract-v0.js are safe and browser-independent.

Stable: the five entity shapes, identity rules, four trust states, lowercase
availability enum, UTC timestamps, WGS84 coordinates and documented event payloads.
Join by IDs; GeoJSON points use [longitude, latitude]. A Building marker is not
availability. RoomType is not a physical unit. Floorplan unit_id is always null.

Nullable/unknown: rent, area, dates, coordinates, eligibility, missing unit/type
references and historical source URLs. Preserve null; never substitute zero or
current availability. Name-based type IDs are lower-confidence and can change
when a native ID becomes known. Historical IDs are unique only within this stream.

All currently unqualified live targets remain EXPERIMENTAL when otherwise healthy;
known failures become ERROR and stopped monitoring OFFLINE. Do not replace this
with green/VERIFIED based on a successful request. Only use current_available to
filter trusted live availability; preserve the raw availability label separately.

source_values retains original IDs/values; projection_issues explains alias
conflicts and safe normalization. Historical catalog events retain documented
legacy limitations and must not be reinterpreted as transactions or precise
market release times. No history merge, silent truncation or invented provenance.
