import assert from 'node:assert/strict';
import test from 'node:test';
import {OPTIONS} from '../outputs/Amsterdam-Housing-Watch/config.js';
test('18 choices, exact paths, no cross-property or generic booking claims',()=>{
 assert.equal(Object.keys(OPTIONS).length,18);
 const city=OPTIONS['social-city'];
 const page={title:'Student room in Amsterdam centre',location:{href:city.url},body:{innerText:'All-inclusive student rooms in Amsterdam City. No rooms available in Amsterdam City. We still have rooms available in Amsterdam West. Book your room today. Rooms are available now'}};
 assert.equal(city.parse(page).pageSignal,'noHomes');
 assert.equal(OPTIONS['social-west'].parse(page).error,'structure');
 page.body.innerText='All-inclusive student rooms in Amsterdam City. Book now!';
 assert.equal(city.parse(page).pageSignal,'noticeOnly');
 page.body.innerText='Access denied';
 assert.equal(city.parse(page).error,'verification');
});
test('directory counts require all homes and no active filters',()=>{
 const watch=OPTIONS['h2s-java'];
 const label=(innerText,checked)=>({innerText,getClientRects:()=>[1],querySelector:()=>({checked})});
 const labels=[label('All homes\n30',true),label('Java Eiland\n0',false)];
 const doc={location:{href:watch.url},title:'Choose your new home · Netherlands · Codomo',body:{innerText:''},querySelectorAll:()=>labels};
 assert.deepEqual(watch.parse(doc).signals,{'h2s-java':0});
 labels.push(label('Amsterdam',true));
 assert.equal(watch.parse(doc).error,'structure');
 assert.equal(watch.matches(watch.url+'?city=Amsterdam'),false);
});
