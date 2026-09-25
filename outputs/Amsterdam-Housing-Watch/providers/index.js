import '../model/listing.js';
import './rentcafe.js';
import './our-domain.js';
import './our-campus.js';
import './our-domain-diemen.js';
import './student-experience.js';
import './xior.js';
export const providers = globalThis.HousingProviders;
export function getProvider(id) {
  const adapter = providers[id];
  if (!adapter) throw new Error('Unknown provider: ' + id);
  return adapter;
}
