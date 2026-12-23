// Do not strip punctuation before validating the *entire* number.
export function decimal(value, money = true) {
  const s = value.trim();
  let n;
  if (/^\d{1,6}([,.]\d{1,2})?$/.test(s)) n = Number(s.replace(',', '.'));
  else if (money && /^\d{1,3}(,\d{3})(\.\d{1,2})?$/.test(s)) n = Number(s.replace(',', ''));
  else if (money && /^\d{1,3}(\.\d{3})(,\d{1,2})?$/.test(s)) n = Number(s.replace('.', '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

export function interval(raw, kind) {
  if (!raw) return null;
  const size = kind === 'size';
  const s = size ? raw.replace(/\s*m(?:²|2|\^\{2\})$/i, '') : raw;
  if (size && s === raw) return null;
  const parts = s.split(/\s*(?:[-–—]|\bto\b|\btot\b)\s*/i);
  if (parts.length > 2) return null;
  const [min, max = min] = parts.map(v => decimal(size ? v : v.replace(/^€\s*/, ''), !size));
  if (min == null || max == null || max < min || (kind !== 'service' && min === 0)) return null;
  return {min, max};
}

export function empty(issue) {
  return {
    facts: {
      rent_min: null, rent_max: null, rent_basis: null, rent_kind: null,
      service_cost_min: null, service_cost_max: null, size_min_m2: null, size_max_m2: null,
      capacity: null, occupancy: null, furnished: null, private_bathroom: null,
      private_kitchen: null, self_contained: null, allowance: 'unknown'
    },
    evidence: {}, issues: issue ? [issue] : []
  };
}

export function setRange(result, kind, raw) {
  if (raw) result.evidence[kind] = raw.slice(0, 80);
  const range = interval(raw, kind);
  if (!range) {
    result.issues.push((raw ? 'invalid_' : 'missing_') + kind);
    return;
  }
  const f = result.facts;
  if (kind === 'size') {
    f.size_min_m2 = range.min;
    f.size_max_m2 = range.max;
  } else if (kind === 'service') {
    f.service_cost_min = range.min;
    f.service_cost_max = range.max;
  } else {
    f.rent_min = range.min;
    f.rent_max = range.max === range.min ? null : range.max;
    f.rent_basis = f.rent_max == null ? 'advertised_starting_price' : 'advertised_range';
  }
}

// Huurtoeslag signals describe what the provider says, never the tenant.
export function allowance(result, lines) {
  result.facts.allowance = 'unknown';
  const no = lines.find(s =>
    /^(?:(?:no|not eligible for) (?:rent(?:al)?|housing) allowance|(?:rent(?:al)?|housing) allowance[: ]+no|geen (?:recht op )?huurtoeslag|huurtoeslag[: ]+nee)\.?$/i.test(s) ||
    /^(?:due to the temporary nature of your stay, )?it is not possible to apply for housing benefits (?:while staying )?at student experience amsterdam minervahaven\.?$/i.test(s));
  const yes = lines.find(s => /^(?:rent(?:al)? allowance \(NL\)|(?:rent(?:al)?|housing) allowance[: ]+yes|huurtoeslag[: ]+(?:ja|mogelijk))$/i.test(s));
  if (no && yes) result.issues.push('conflicting_allowance');
  else if (no) result.facts.allowance = 'provider_excludes';
  else if (yes) result.facts.allowance = 'provider_indicates_possible';
  if (no || yes) result.evidence.allowance = [no, yes].filter(Boolean).map(s => s.slice(0, 190)).join(' | ');
}

export function facilities(result, lines) {
  const rows = [
    ['furnished', /^(?:fully )?furnished$/i, /^unfurnished$/i],
    ['private_bathroom', /\b(?:private|en-suite) bathroom\b/i, /\bshared bathroom\b/i],
    ['private_kitchen', /\bprivate kitchen(?:ette)?\b/i, /\bshared kitchen\b/i],
    ['self_contained', /^self-contained unit\b/i, /^non-self-contained unit\b/i]
  ];
  for (const [key, yes, no] of rows) {
    const pos = lines.find(s => yes.test(s) && !/\b(?:no|not|without)\b/i.test(s));
    const neg = lines.find(s => no.test(s) && !/\b(?:no|not|without)\b/i.test(s));
    if (!pos && !neg) continue;
    if (pos && neg) result.issues.push('conflicting_' + key);
    else result.facts[key] = !!pos;
    result.evidence[key] = [pos, neg].filter(Boolean).map(v => v.slice(0, 110)).join(' | ');
  }
}

// A room card is accepted once only. Never look beyond its own price into
// a neighbouring layout, a deposit breakdown, or the site's FAQ.
export function card(lines, title, boundary) {
  const starts = lines.flatMap((v, i) => v.toLowerCase() === title.toLowerCase() ? [i] : []);
  const hits = [];
  for (const start of starts) {
    const block = [];
    for (let i = start + 1; i < Math.min(start + 36, lines.length); i++) {
      const s = lines[i];
      if (boundary(s)) break;
      block.push(s);
      if (/^from\s*€/i.test(s)) {
        if (/^(?:from\s*)?€/i.test(lines[i+1] ?? '')) return empty('conflicting_prices');
        break;
      }
    }
    if (block.some(v => /^from\s*€/i.test(v) || /m(?:²|2|\^\{2\})$/i.test(v))) hits.push(block);
  }
  if (hits.length !== 1) return empty(hits.length ? 'duplicate_cards' : 'card_not_found');
  const block = hits[0], result = empty();
  result.evidence.title = title;
  const sizes = block.filter(s => /^[\d.,][\d.,\s–—-]*m(?:²|2|\^\{2\})$/i.test(s));
  if (sizes.length > 1) return empty('ambiguous_card');
  setRange(result, 'size', sizes[0]);
  const price = block.at(-1)?.match(/^from\s*(€.+?)\s*(?:\/\s*month|per month|p\/m)$/i);
  setRange(result, 'rent', price?.[1]);
  if (price) result.evidence.rent = price[0].slice(0, 90);
  facilities(result, block);
  allowance(result, block);
  return {...result, block};
}
