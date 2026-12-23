import {readFileSync} from 'node:fs';
import {TARGETS} from '../../outputs/Amsterdam-Housing-Watch/providers/registry.js';
import {empty} from './fields.mjs';
import {domain} from './providers/domain.mjs';
import {studentExperience} from './providers/student-experience.mjs';
import {xior} from './providers/xior.mjs';

const catalog = new URL('../../data/processed/student_housing_buildings.json', import.meta.url);
const adapters = new Map([['domain', domain], ['student-experience', studentExperience], ['xior', xior]]);
const compareKeys = ['rent_min', 'rent_max', 'rent_basis', 'size_min_m2', 'size_max_m2', 'capacity',
  'furnished', 'private_kitchen', 'private_bathroom'];

// The command accepts building IDs only. URLs come from the checked-in room
// catalog and must also match the provider's origin and building in the registry.
export function sources(building = 'all') {
  const pages = new Map();
  for (const b of JSON.parse(readFileSync(catalog, 'utf8')).buildings) {
    if (!['domain-south-east','domain-diemen','se-minervahaven','xior-karspeldreef','xior-naritaweg'].includes(b.id)) continue;
    if (building !== 'all' && building !== b.id) continue;
    const target = Object.values(TARGETS).find(t => t.building_id === b.id && t.provider === b.provider);
    for (const room of b.room_types ?? []) {
      const u = new URL(room.source_url);
      if (!target || !adapters.has(b.provider) || room.building_id !== b.id || room.provider !== b.provider ||
          u.protocol !== 'https:' || u.origin !== new URL(target.providerUrl).origin ||
          u.username || u.password || u.search || u.hash || u.href !== room.source_url) {
        throw Error('Unexpected source for ' + room.id);
      }
      if (!pages.has(u.href)) pages.set(u.href, {url: u.href, building_id: b.id, rooms: []});
      const page = pages.get(u.href);
      if (page.building_id !== b.id) throw Error('Ambiguous building');
      page.rooms.push(room);
    }
  }
  if (!pages.size) throw Error('No supported room profiles for ' + building);
  return [...pages.values()];
}

export function blocked(text) {
  return /access denied|just a moment\.\.\.|verify (?:that )?you are human|checking your browser|too many requests|please complete (?:the )?captcha|attention required! \| cloudflare/i.test(text);
}

function normalize(text) {
  return text.replace(/[\u200b-\u200d\ufeff]/g, '').replace(/m\s*\n2\b/g, 'm²')
    .split(/\r?\n|\t/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

export function inspect(source, input, mode = 'snapshot') {
  const lines = typeof input?.text === 'string' ? normalize(input.text) : [];
  const failure = !input ? 'not_supplied'
    : input.url !== source.url ? 'url_mismatch'
    : input.error || (blocked(input.text) ? 'blocked' : !lines.length ? 'empty_page' : null);
  const online = mode === 'browser';
  return source.rooms.map(room => {
    const {facts, evidence, issues} = failure ? empty(failure) : adapters.get(room.provider)(lines, room, source.rooms);
    const previous = Object.fromEntries(compareKeys.map(k => [k, room[k] ?? null]));
    const differences = compareKeys.filter(k => facts[k] != null && facts[k] !== previous[k])
      .map(field => ({field, previous: previous[field], observed: facts[field]}));
    const missing = ['rent_min','size_min_m2','capacity','private_bathroom','private_kitchen','furnished']
      .filter(k => facts[k] == null);
    if (facts.allowance === 'unknown') missing.push('allowance');
    return {
      building_id: room.building_id, room_type_id: room.id, name: room.name, source_url: room.source_url,
      mode, observed_at: online && !failure ? input.observed_at : null,
      catalog_checked_at: room.source_checked_at, previous,
      status: failure || !evidence.title ? 'unreadable' : issues.length || differences.length ? 'review'
        : missing.length ? 'partial' : 'matched',
      facts, evidence, differences, missing, issues: [...new Set(issues)]
    };
  });
}

// Replays are deliberately undated. A cached copy cannot refresh the catalog.
export function replay(pages, snapshots) {
  if (!Array.isArray(snapshots)) throw Error('Expected a JSON array of {url, text}');
  const inputs = new Map();
  for (const s of snapshots) {
    if (!pages.some(p => p.url === s?.url) || typeof s.text !== 'string' || inputs.has(s.url)) {
      throw Error('Unknown, duplicate or malformed snapshot');
    }
    inputs.set(s.url, {url: s.url, text: s.text});
  }
  return pages.flatMap(p => inspect(p, inputs.get(p.url)));
}
