import {card, empty} from '../fields.mjs';

export function xior(lines, room, rooms) {
  const building = room.building_id.slice('xior-'.length);
  if (!lines.some(s => s.toLowerCase() === building)) return empty('title_mismatch');
  const names = new Set(rooms.map(r => r.name.toLowerCase()));
  const result = card(lines, room.name, s =>
    names.has(s.toLowerCase()) || /^(?:monthly advance|discover your|check availability|room photos|stays that)/i.test(s));
  if (!result.block) return result;
  const {block, ...row} = result;
  if (block.filter(s => /^private$/i.test(s)).length > 1 ||
      block.filter(s => /^features(?: show)?$/i.test(s)).length > 1) return empty('ambiguous_card');
  // Building advance charges cannot be assigned to one type.
  if (row.facts.rent_min != null) row.facts.rent_kind = 'advertised';
  const titleCount = room.name.match(/\((\d) pers\)$/i);
  const count = block.find(s => /^allow \d persons? in the room$/i.test(s));
  if (count || titleCount) {
    const match = count?.match(/\d/)[0];
    if (match && titleCount && match !== titleCount[1]) row.issues.push('conflicting_occupancy');
    else {
      row.facts.capacity = Number(match ?? titleCount[1]);
      row.facts.occupancy = row.evidence.occupancy = count || titleCount[0];
    }
  }
  if (/\/ (?:un)?furnished$/i.test(room.name)) {
    const furnished = !/unfurnished$/i.test(room.name);
    if (row.facts.furnished === !furnished || row.issues.includes('conflicting_furnished')) {
      row.facts.furnished = null;
      row.issues.push('conflicting_furnished');
    } else {
      row.facts.furnished = furnished;
      row.evidence.furnished = room.name;
    }
  }
  if (row.facts.self_contained && block.includes('Full kitchen') && row.facts.private_kitchen == null &&
      !row.issues.includes('conflicting_private_kitchen')) {
    row.facts.private_kitchen = true;
    row.evidence.private_kitchen = 'Full kitchen + ' + row.evidence.self_contained;
  }
  return row;
}
