import {allowance, card, empty} from '../fields.mjs';

export function studentExperience(lines, room, rooms) {
  if (!lines.some(s => /^(?:student experience )?amsterdam minervahaven$/i.test(s))) return empty('title_mismatch');
  const names = new Set(rooms.map(r => r.name.toLowerCase()));
  const result = card(lines, room.name, s => names.has(s.toLowerCase()) || /^(?:amsterdam minervahaven|check availability|take a look at our studios)$/i.test(s));
  if (!result.block) return result;
  const {block, ...row} = result;
  if (row.facts.rent_min != null) {
    const inclusive = block.find(s => /\bprice includes VAT, electricity, water/i.test(s));
    row.facts.rent_kind = inclusive ? 'inclusive' : 'advertised';
    if (inclusive) row.evidence.inclusions = inclusive.match(/price includes [^.]+/i)[0].slice(0, 105);
  }
  // Only use statements explicitly covering this entire residence.
  const sharedRule = lines.find(s => /\ball studios include a private kitchen and bathroom\b/i.test(s));
  if (sharedRule) {
    for (const key of ['private_kitchen', 'private_bathroom']) {
      if (row.facts[key] === false) {
        row.facts[key] = null;
        row.issues.push('conflicting_' + key);
      } else if (!row.issues.includes('conflicting_' + key)) {
        row.facts[key] = true;
        row.evidence[key] = sharedRule.match(/all studios include a private kitchen and bathroom/i)[0];
      }
    }
  }
  const rules = lines.filter(s => /housing benefits?.*student experience amsterdam minervahaven/i.test(s));
  allowance(row, [...block, ...rules]);
  return row;
}
