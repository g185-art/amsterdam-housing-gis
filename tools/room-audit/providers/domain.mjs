import {allowance, empty, facilities, setRange} from '../fields.mjs';

function expectedTitle(url) {
  return new URL(url).pathname.split('/').at(-1)
    .replace(/---short-stay$/, '').replace(/-amsterdam$/, '')
    .replace('1-bedroom-furnished-apartment','1-bedroom-apartment-furnished')
    .replace('2-bedroom-2-bathroom-superior','2-bedroom-(2-bathroom)-superior')
    .replaceAll('-', ' ');
}

export function domain(lines, room) {
  const split = lines.flatMap((s, i) => /^base rent from$/i.test(s) ? [i] : []);
  if (split.length !== 1) return empty(split.length ? 'duplicate_cards' : 'missing_profile');
  const start = split[0];
  const heading = lines.slice(0, start).find(s => s.toLowerCase() === expectedTitle(room.source_url));
  // A dedicated Diemen URL has also served a generic multi-type "Studios" page.
  if (!heading) return empty('title_mismatch');
  const result = empty(), f = result.facts, e = result.evidence;
  e.title = heading;
  const profile = lines.slice(start, start + 20);
  const field = pattern => {
    const hits = profile.flatMap((s, i) => pattern.test(s) ? [profile[i+1]] : []);
    if (hits.length > 1) result.issues.push('duplicate_label');
    return hits.length === 1 ? hits[0] : null;
  };
  if (/^(?:p\/m|per month|\/month)\*?$/i.test(profile[2])) {
    setRange(result, 'rent', profile[1]);
    if (f.rent_min != null) f.rent_kind = 'base';
    e.rent = profile.slice(0, 3).join(' ').slice(0, 90);
  } else result.issues.push('unconfirmed_monthly_period');
  const charges = field(/^service charges$/i);
  if (charges && profile[profile.indexOf(charges)+1]?.match(/^(?:p\/m|per month|size)\*?$/i)) {
    setRange(result, 'service', charges);
  } else result.issues.push('missing_service');
  setRange(result, 'size', field(/^size$/i));
  const people = field(/^suitable for$/i);
  if (people) {
    e.occupancy = people.slice(0, 65);
    const simple = people.match(/^(?:max\.? )?(?:1 or )?([1-9]) (?:person|people|persons)$/i);
    const family = people.match(/^max\.? (\d) adults? \+ (\d) children$/i);
    if (simple) f.capacity = Number(simple[1]);
    if (family) f.capacity = Number(family[1]) + Number(family[2]);
    if (f.capacity) f.occupancy = people;
    else result.issues.push('unclear_occupancy');
  }
  const feature = field(/^feature$/i);
  facilities(result, [feature, ...lines.slice(Math.max(0, start-8), start)].filter(Boolean));
  allowance(result, profile);
  return result;
}
