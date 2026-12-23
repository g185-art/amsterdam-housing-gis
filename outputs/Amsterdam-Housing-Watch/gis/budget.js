// Static catalogue estimates only. No inventory, subsidy or historical rent inputs.
const valid = n => Number.isFinite(n) && n >= 0;
const cents = n => Math.round(n * 100);
export function priceTrust(p, r, now = Date.now()) {
 if (p.id === 'xior-karspeldreef') return 'conflict';
 if (r.price_status === 'stay_quote') return 'dynamic';
 if (r.price_status === 'dated_tariff') return 'historical';
 if (!valid(r.rent_min) || r.verification_status !== 'VERIFIED') return 'unknown';
 const date = Date.parse(r.rent_verified_at || r.source_checked_at);
 if (!Number.isFinite(date) || date > now || !/^https:\/\//.test(r.rent_source_url || r.source_url)) return 'unknown';
 if (now - date > 90 * 86400000) return 'stale';
 return p.id === 'se-ndsm' ? 'undated' : 'published';
}

export function monthlyCost(p, r) {
 if (p.id === 'xior-karspeldreef' || !valid(r.rent_min)) return null;
 if (r.rent_basis === 'advertised_inclusive_starting_price')
   return {low:cents(r.rent_min), high:null, kind:'included'};
 if (!['advertised_rent_excl_service_costs','advertised_starting_price'].includes(r.rent_basis)) return null;
 // Only add charges for providers reviewed as quoting rent separately.
 if (!['se-ndsm','domain-south-east','domain-diemen','xior-naritaweg','xior-brinktoren'].includes(p.id)) return null;
 if (!valid(p.service_cost_min) || !valid(p.service_cost_max) || p.service_cost_max < p.service_cost_min) return null;
 const ndsm = p.id === 'se-ndsm';
 // NDSM lists a separate €75–90 advance for heat and hot water.
 const low = cents(r.rent_min) + cents(p.service_cost_min) + (ndsm ? 7500 : 0);
 if (valid(r.rent_max) && r.rent_max >= r.rent_min)
   return {low, high:cents(r.rent_max)+cents(p.service_cost_max)+(ndsm ? 9000 : 0), kind:'range'};
 // Building-wide fees cannot identify a particular unit's exact service charge.
 return {low, high:null, kind:'floor'};
}

export function buildingCost(p) {
 if (p.room_types?.[0]?.price_status === 'dated_tariff' && valid(p.rent_min) && valid(p.service_cost_min))
   return {low:cents(p.rent_min)+cents(p.service_cost_min),high:null,kind:'building'};
 const costs=(p.room_types || []).map(r=>monthlyCost(p,r)).filter(Boolean);
 return costs.length ? {low:Math.min(...costs.map(c=>c.low)),high:null,kind:'building'} : null;
}

export function compareCost(cost, limit) {
 if (!cost) return 'unclear';
 if (limit == null) return null;
 if (cost.low > cents(limit)) return 'over';
 if (cost.high != null && cost.high <= cents(limit)) return 'within';
 return 'possible';
}
