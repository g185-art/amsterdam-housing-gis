import test from 'node:test';import assert from 'node:assert/strict';import {DOMParser} from 'linkedom';
import '../outputs/Amsterdam-Housing-Watch/providers/index.js';import '../outputs/Amsterdam-Housing-Watch/providers/xior.js';
const card=(id,name,unavailable=false,price='From €1.344,00 pm')=>`<label><input name="room_type" data-room-id="${id}" ${unavailable?'disabled':''}><span class="modal-room-name">${name}</span><span class="modal-room-price">${price}</span>${unavailable?'<span class="modal-room-unavailable-badge">Not available</span>':''}</label>`;
const room=id=>`<input name="selected_room" data-room-id="${id}" data-apply-url="https://naritaweg-xiorstudenthousing.securerc.co.uk/onlineleasing/nlanabas-naritaweg-barajasweg-amsterdam-202/oleapplication.aspx?UnitID=403157">`;
const doc=(body,step='2')=>new DOMParser().parseFromString(`<html><body><form id="yardi-modal-form"><div class="modal-step--active" data-step="${step}"></div>${body}</form></body></html>`,'text/html');
for(const slug of ['brinktoren','karspeldreef','naritaweg'])test('Xior '+slug+' room-type parsing, stale URL guard, duplicates and missing price',()=>{
 const a=globalThis.HousingProviders['xior-'+slug];
 const r=a.parse(doc(card('29892','Observed room type')+room('29892')+card('29893','Another type',true)));
 assert.equal(r.error,null);assert.equal(r.plans.length,2);assert.equal(r.plans[0].status,'available');assert.equal(r.plans[1].status,'unavailable');
 const l=a.normalize(r.plans[0],0);assert.equal(l.provider,'xior');assert.equal(l.building_id,'xior-'+slug);assert.equal(l.rent,null);assert.equal(l.rent_min,1344);assert.equal(l.room_number,null);
 assert.equal(a.parse(doc(card('1','A',true)+room('1'))).plans[0].status,'unavailable');
 assert.equal(a.parse(doc(card('1','A')+room('1'),'1')).plans[0].status,'unknown');
 assert.equal(a.parse(doc(card('1','A')+card('1','A'))).error,'structure');
 assert.equal(a.normalize(a.parse(doc(card('1','A',true,''))).plans[0],0).rent_min,null);
 assert.equal(a.parse(doc('')).error,'structure');
});

test('Xior preparer refuses verification-disabled and submit buttons',async()=>{
 const a=globalThis.HousingProviders['xior-naritaweg'],calls=[];
 const document=doc(card('1','A'));
 document.body.insertAdjacentHTML('afterbegin','<a class="js-open-yardi-booking">Check Availability</a>');
 document.querySelector('form').insertAdjacentHTML('beforeend','<button type="button" class="js-yardi-next" data-current-step="1" disabled>Next</button>');
 document.querySelector('a').click=()=>calls.push('open');
 const next=document.querySelector('button');next.click=()=>calls.push('query');
 await a.prepare(document);assert.deepEqual(calls,['open']);
 calls.length=0;next.type='submit';await a.prepare(document);assert.deepEqual(calls,['open']);
});

test('a visible verification panel pauses a Xior target without querying rooms',async()=>{
 const document=doc(card('1','A'));
 document.body.insertAdjacentHTML('afterbegin','<a class="js-open-yardi-booking">Check Availability</a><div id="yardi-modal"><div class="js-yardi-turnstile-wrap"></div></div>');
 document.querySelector('form').insertAdjacentHTML('beforeend','<button type="button" class="js-yardi-next" data-current-step="1">Next</button>');
 const panel=document.querySelector('.js-yardi-turnstile-wrap');
 panel.getClientRects=()=>[{}];
 let clicks=0;
 document.querySelector('button').click=()=>clicks++;
 for(const key of ['xior-brinktoren','xior-karspeldreef','xior-naritaweg']){
  const a=globalThis.HousingProviders[key];
  await a.prepare(document);
  assert.equal(a.parse(document).error,'verification');
 }
 assert.equal(clicks,0);
 panel.getClientRects=()=>[];
 assert.equal(globalThis.HousingProviders['xior-brinktoren'].parse(document).error,null);
});
