import test from 'node:test';import assert from 'node:assert/strict';import {DOMParser} from 'linkedom';
import '../outputs/Amsterdam-Housing-Watch/providers/index.js';
import '../outputs/Amsterdam-Housing-Watch/providers/student-experience.js';
const adapter=globalThis.HousingProviders['student-experience'];
const card=(id='11',name='Signature studio',action='I want this studio',price='€ 1.799,00')=>`<a class="studio" href="https://studentexperience.com/studio-types/${id}?los=shortstay&academicTermId=1646"><span class="studio-title-location">Amsterdam Minervahaven</span><span class="studio-title-type">${name}</span><span class="studio-price-label">From</span><span class="studio-price-amount">${price}/Month</span><span class="button">${action}</span></a>`;
const parse=html=>adapter.parse(new DOMParser().parseFromString(`<html><body><form id="filterForm"><select id="shortstay-location"><option selected value="2">Amsterdam Minervahaven</option></select></form>${html}</body></html>`,'text/html'));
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
 const p=parse(terms+card()).plans[0];const l=adapter.normalize(p,0);
 assert.equal(l.available_from,null);assert.equal(l.contract_start,'2026-09-04');
 assert.equal(adapter.normalize(parse(card()).plans[0],0).contract_start,null);
});
