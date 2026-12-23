import test from 'node:test';import assert from 'node:assert/strict';import {DOMParser} from 'linkedom';
import {readFileSync} from 'node:fs';
import '../outputs/Amsterdam-Housing-Watch/providers/index.js';
import '../outputs/Amsterdam-Housing-Watch/providers/student-experience.js';
const adapter=globalThis.HousingProviders['student-experience'];
const card=(id='11',name='Signature studio',action='I want this studio',price='€ 1.799,00')=>`<a class="studio" href="https://studentexperience.com/studio-types/${id}?los=shortstay&academicTermId=1646"><span class="studio-title-location">Amsterdam Minervahaven</span><span class="studio-title-type">${name}</span><span class="studio-price-label">From</span><span class="studio-price-amount">${price}/Month</span><span class="button">${action}</span></a>`;
const parse=(html,terms='')=>adapter.parse(new DOMParser().parseFromString(`<html><body><form id="filterForm"><select id="shortstay-location"><option selected value="2">Amsterdam Minervahaven</option></select>${terms}</form>${html}</body></html>`,'text/html'));
test('Minervahaven discovers type/term opportunities, keeps advertised starting price distinct',()=>{
 const r=parse(card()+card('10','Essential studio','More info'));
 assert.equal(r.error,null);assert.equal(r.plans.length,2);assert.equal(r.plans[0].status,'available');assert.equal(r.plans[1].status,'unknown');
 const l=adapter.normalize(r.plans[0],0);assert.equal(l.rent,null);assert.equal(l.rent_min,1799);assert.equal(l.rent_max,null);assert.equal(l.building_id,'se-minervahaven');assert.equal(l.room_type_id,'11');assert.equal(l.unit_id,null);assert.match(l.booking_url,/studio-types\/11/);
});
test('Minervahaven handles missing price, malformed and duplicate identity without false vacancies',()=>{
 assert.equal(adapter.normalize(parse(card('11','A','I want this studio','')).plans[0],0).rent_min,null);
 assert.equal(parse(card()+card()).error,'structure');assert.equal(parse('').error,'structure');
 assert.equal(parse(card('11','A','Fully booked')).plans[0].status,'unavailable');
});

test('Minervahaven date follows the matching published term, never another term',()=>{
 const terms='<select id="shortstay-term"><option value="1646">12 Months (04-Sep-2026 - 03-Sep-2027)</option><option value="1681">12 Months (12-Aug-2026 - 11-Aug-2027)</option></select>';
 const p=parse(card(),terms).plans[0];const l=adapter.normalize(p,0);
 assert.equal(l.available_from,null);assert.equal(l.contract_start,'2026-09-04');
 assert.equal(adapter.normalize(parse(card()).plans[0],0).contract_start,null);
});

test('Minervahaven rejects malformed or unscoped cards instead of omitting them',()=>{
 for(const malformed of [
  card('12').replace('/studio-types/12','/invalid/12'),
  card('12').replace('https://studentexperience.com','https://other.example'),
  card('12').replace('Amsterdam Minervahaven',''),
  card('12').replace('academicTermId=1646','academicTermId=1646&academicTermId=1647')
 ]) assert.equal(parse(card()+malformed).error,'structure');
});

test('Minervahaven marks conflicting or disabled booking signals as partial',()=>{
 for(const ambiguous of [
  card('12').replace('</a>','<span>Fully booked</span></a>'),
  card('12').replace('class="button"','class="button" aria-disabled="true"')
 ]) {
  const result=parse(card()+ambiguous);
  assert.equal(result.error,null);
  assert.equal(result.partial,true);
  assert.equal(result.plans[1].status,'unknown');
 }
});

test('archived Minervahaven page supplies a term catalog and one historical count observation',()=>{
 const html=readFileSync(new URL('../data/raw/live-audit-2026-09-24/student-experience-dom.html',import.meta.url),'utf8');
 const result=adapter.parse(new DOMParser().parseFromString(html,'text/html'));
 assert.equal(result.error,null);
 assert.deepEqual(result.academicTerms.map(term=>term.id),['1694','1665']);
 assert.equal(result.selectedAcademicTermId,null);
 assert.equal(result.plans.length,1);
 const listing=adapter.normalize(result.plans[0],'2026-09-24T12:00:00Z');
 assert.equal(listing.listing_id,'student-experience:floorplan:id:10_1665');
 assert.equal(listing.remaining_studio_count,1);
 assert.equal(listing.room_type_id,'10');
 assert.equal(listing.academic_term_id,'1665');
 assert.equal(listing.unit_id,null);
 assert.equal(listing.rent,null);
 assert.equal(listing.rent_min,1750);
 assert.equal(listing.observed_at,'2026-09-24T12:00:00.000Z');
 assert.equal(listing.booking_url,'https://studentexperience.com/studio-types/10?los=shortstay&academicTermId=1665');
});

test('academic-term selection identifies scoped observations without assuming catalog coverage',()=>{
 const terms='<select id="shortstay-term"><option selected value="1646">12 Months (31-Feb-2026)</option></select>';
 const same=card().replace('academicTermId=1646','academicTermId=1646&amp;utm_source=fixture#heading');
 const result=parse(same,terms);
 assert.equal(result.selectedAcademicTermId,'1646');
 assert.equal(result.plans[0].contractStart,null);
 assert.equal(result.plans[0].bookingUrl,'https://studentexperience.com/studio-types/11?los=shortstay&academicTermId=1646');
 assert.equal(parse(card().replace('1646','1700'),terms).error,'structure');
 assert.equal(parse(card().replace('1646','1700'),terms.replace(' selected','')).error,'structure');
 assert.equal(parse(card(),terms.replace('</select>','<option value="1646">Duplicate</option></select>')).error,'structure');
 assert.equal(parse(card()+card().replace('1646','1700')).plans.length,2);
});

test('remaining counts are scoped to visible badges and do not fabricate unit listings',()=>{
 const add=(label,html=card())=>html.replace('</a>',`<span class="badge-wrap"><span class="badge">${label}</span></span></a>`);
 const positive=parse(add('Only 2 studios available')).plans[0];
 assert.equal(positive.remainingStudioCount,2);
 assert.equal(positive.status,'available');
 const sold=parse(add('0 studios available',card('11','A','Sold out'))).plans[0];
 assert.equal(sold.remainingStudioCount,0);
 assert.equal(sold.status,'unavailable');
 for(const html of [
  add('0 studios available'),
  add('Only 2 studios available',card('11','A','Sold out')),
  add('Only 2 studios available',add('Only 3 studios available')),
  add('Only 2 studios available',card('11','A','See details')),
  card().replace('class="button"','class="changed-booking-control"'),
  card().replace('class="button"','class="button" style="display: none !important"'),
  card().replace('</a>','<span>Fully booked until September</span></a>'),
 ]){
  const result=parse(html);
  assert.equal(result.partial,true);
  assert.equal(result.plans[0].status,'unknown');
  assert.equal(result.plans[0].remainingStudioCount,null);
 }
 assert.equal(parse(add('Only 2 studios available').replace('class="badge"','class="badge" hidden')).plans[0].remainingStudioCount,null);
});

test('exact rent requires a monthly EUR amount without a starting-price label',()=>{
 const exact=card().replace('>From<','>Monthly rent<');
 const normalized=html=>adapter.normalize(parse(html).plans[0],0);
 assert.equal(normalized(exact).rent,1799);
 assert.equal(normalized(exact).field_status.rent,'VERIFIED');
 for(const unverified of [exact.replace('/Month','/Week'),exact.replace('/Month',''),exact.replace('€','$'),
  exact.replace('1.799,00','1,799'),exact.replace('Monthly rent','Starting price')]){
  assert.equal(normalized(unverified).rent,null);
  assert.equal(normalized(unverified).field_status.rent,'UNKNOWN');
 }
});

test('partial Minervahaven review hint requires a matching positive count and official active card',()=>{
 const partial=first=>parse(first+card('12','Other','More info'));
 const badge='<div class="badge-wrap"><span class="badge">Only 1 studios available</span></div>';
 const positive=partial(card().replace('</a>',badge+'</a>'));
 assert.equal(adapter.reviewCards(positive).length,1);
 for(const r of [partial(card()),partial(card('11','A','More info').replace('</a>',badge+'</a>')),
    partial(card().replace('</a>',badge.replace('1','0')+'</a>')),{...positive,error:'structure'},
    {...positive,plans:[{...positive.plans[0],bookingUrl:'https://example.org'}]}])assert.deepEqual(adapter.reviewCards(r),[]);
});
