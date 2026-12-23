import test from 'node:test';
import assert from 'node:assert/strict';
import {inspect, replay, sources} from './audit.mjs';
import {collect} from './browser.mjs';
import {csv} from './cli.mjs';
import {decimal, interval} from './fields.mjs';

const pages = sources();
const od = pages.find(p => p.url.endsWith('/standard-studio'));
const se = sources('se-minervahaven')[0], xi = sources('xior-karspeldreef')[0];
const fixture = `Standard Studio
Base Rent From
€ 1.023,78
p/m*
Service Charges
€ 110,12 - € 123,45
p/m
Size
19.8 - 25 m²
Type
Free Market
Feature
Furnished
Suitable for
Max 2 adults + 2 children`;
const parse = (page, text) => inspect(page, {url:page.url, text});

test('catalog and registry provide a unique mapping for each canonical ID', () => {
  const rooms = pages.flatMap(p => p.rooms);
  assert.equal(new Set(rooms.map(r => r.id)).size, 29);
  assert.equal(rooms.length, 29);
  assert.equal(pages.length, 19);
  assert.throws(() => sources('https://example.org'));
  assert.throws(() => replay(pages,[{url:'https://example.org',text:'a'}]));
  assert.throws(() => replay(pages, Array(2).fill({url:od.url,text:'a'})));
});

test('whole-number matching handles both locales and malformed grouping', () => {
  for (const v of ['1.234,56','1,234.56','1234.56','1234,56']) assert.equal(decimal(v),1234.56);
  for (const v of ['1,11.39','1.00.00','€ 2','-1','', 'NaN','1,20,000']) assert.equal(decimal(v),null);
  assert.equal(interval('22-18 m²','size'),null);
  assert.equal(interval('22','size'),null);
  assert.deepEqual(interval('1,000 – €1,200','rent'),{min:1000,max:1200});
});

test('OD separates monthly base rent, service fees, area and family composition', () => {
  const [r] = parse(od, fixture);
  assert.equal(r.facts.rent_min,1023.78);
  assert.equal(r.facts.rent_max,null);
  assert.equal(r.facts.rent_kind,'base');
  assert.equal(r.facts.service_cost_min,110.12);
  assert.equal(r.facts.service_cost_max,123.45);
  assert.equal(r.facts.size_min_m2,19.8);
  assert.equal(r.facts.capacity,4);
  assert.match(r.facts.occupancy,/children/);
  assert.equal(r.facts.allowance,'unknown');
  assert.equal(r.differences.find(d=>d.field==='rent_min').observed,1023.78);
  assert.equal(r.observed_at,null);
  assert.equal(r.room_type_id,od.rooms[0].id);
  assert.equal(r.facts.availability,undefined);
});

test('bad rent, wrong period, duplicate profile or repurposed page cannot change a price', () => {
  for (const s of [fixture.replace('1.023,78','1,11.39'),fixture.replace('p/m*','per week'),
    fixture.replace('Standard Studio','Studios'),fixture+'\n'+fixture]) {
    const [r] = parse(od,s);
    assert.equal(r.facts.rent_min,null);
    assert.ok(r.issues.length);
    assert.ok(!r.differences.some(d => d.field==='rent_min'));
  }
});

test('Minervahaven isolates Core Flex and Core and keeps deposit out of monthly cost', () => {
  const rows = parse(se,`Amsterdam Minervahaven
Core Flex
23,5-25 m²
Furnished
Price includes VAT, electricity, water
From € 1.200,00/Month
Check availability
Amsterdam Minervahaven
Core
21-23 m²
From € 990/Month
Deposit € 3000
It is not possible to apply for housing benefits at Student Experience Amsterdam Minervahaven.`);
  const core = rows.find(r=>r.name==='Core'), flex=rows.find(r=>r.name==='Core Flex');
  assert.equal(core.facts.rent_min,990);
  assert.equal(flex.facts.rent_min,1200);
  assert.equal(flex.facts.rent_kind,'inclusive');
  assert.equal(flex.facts.allowance,'provider_excludes');
  assert.equal(flex.facts.size_min_m2,23.5);
  assert.equal(core.facts.capacity,null);
  assert.equal(rows.filter(r=>r.status==='unreadable').length,4);
});

test('Xior card-specific allowance and occupancy do not leak across types', () => {
  const text = `Karspeldreef
Comfy
Private
21m²
Private bathroom
From € 890 per month
Comfy (2 pers)
Private
30m2
Rent allowance (NL)
From € 995 per month
Monthly advance charges
€ 510
Rent allowance (NL)`;
  const rows = parse(xi,text);
  const one=rows.find(r=>r.name==='Comfy'), two=rows.find(r=>r.name==='Comfy (2 pers)');
  assert.equal(one.facts.allowance,'unknown');
  assert.equal(one.facts.capacity,null);
  assert.equal(one.facts.service_cost_min,null);
  assert.equal(two.facts.capacity,2);
  assert.equal(two.facts.allowance,'provider_indicates_possible');
  assert.equal(two.facts.rent_kind,'advertised');
  assert.equal(parse(xi,text.replace('30m2','30m2\nNo rent allowance')).find(r=>r.name===two.name).facts.allowance,'unknown');
  assert.equal(parse(xi,text.replace('From € 890 per month','')).find(r=>r.name===one.name).facts.rent_min,null);
  assert.ok(parse(xi,text+'\n'+text).every(r=>r.status==='unreadable'));
});

test('challenge, unmatched URL, missing snapshots yield no inferred changes', () => {
  for (const item of [undefined,{url:'https://example.org',text:fixture},{url:od.url,text:'Access denied\n'+fixture}]) {
    const [row] = inspect(od,item);
    assert.equal(row.status,'unreadable');
    assert.deepEqual(row.differences,[]);
    assert.equal(row.facts.rent_min,null);
  }
});

test('back off one origin on rate limit, continue other providers', async () => {
  const visits=[];
  const rows=await collect([od, pages.find(p=>p.url.endsWith('studio-suite')), xi], async p=>{
    visits.push(p.url);
    return {url:p.url,error:'http_429'};
  },async()=>{});
  assert.deepEqual(visits,[od.url,xi.url]);
  assert.deepEqual(rows[1].issues,['origin_paused']);
  assert.ok(rows.every(r=>r.observed_at===null));
});

test('spreadsheet export quotes fields and protects formula-like snippets', () => {
  const [row]=parse(od,fixture);
  row.evidence.rent='  =1+2,"quoted"';
  assert.ok(csv([row]).includes(`"'  =1+2,""quoted"""`));
});

test('conditional language and opposing building rules never imply eligibility', () => {
  const text = 'Amsterdam Minervahaven\nCore\n21m²\nRent allowance (NL)\nFrom € 900/Month\n' +
    'It is not possible to apply for housing benefits at Student Experience Amsterdam Minervahaven.';
  const row = parse(se,text).find(r=>r.name==='Core');
  assert.equal(row.facts.allowance, 'unknown');
  assert.ok(row.issues.includes('conflicting_allowance'));
  assert.equal(parse(od, fixture+'\nFor some people there is no rent allowance')[0].facts.allowance,'unknown');
  assert.equal(parse(od, fixture+'\nRent allowance: No')[0].facts.allowance,'provider_excludes');
});

test('unmapped adjacent Xior cards and multiple prices are ambiguous', () => {
  for (const tail of ['Other type\nPrivate\nRent allowance (NL)\nFrom € 999 per month',
    'From € 910 per month\nFrom € 999 per month']) {
    const row=parse(xi,'Karspeldreef\nComfy\nPrivate\n21m²\n'+tail).find(r=>r.name==='Comfy');
    assert.equal(row.facts.rent_min,null);
    assert.equal(row.facts.allowance,'unknown');
    assert.equal(row.status,'unreadable');
  }
});

test('transport mock rejects redirects, challenges, HTTP errors and unexpected hosts', async () => {
  const {capture} = await import('./browser.mjs');
  async function simulate(status, challenge=false) {
    let intercept, closed=false;
    const frame={};
    const req = {frame:()=>frame,isNavigationRequest:()=>true,url:()=>od.url,
      method:()=>'GET',redirectedFrom:()=>null};
    const page = {
      mainFrame:()=>frame, url:()=>od.url, setDefaultTimeout(){},
      async goto() {
        const response={status:()=>status,ok:()=>status===200,request:()=>req,
          headers:()=>({'content-type':'text/html'}),async dispose(){}};
        let count=0;
        const route={request:()=>req,async fetch(options) {
          assert.equal(options.maxRedirects,0);count++;return response;
        },async abort(){},async fulfill(){}};
        await intercept({...route,request:()=>({...req,url:()=>'https://example.org',isNavigationRequest:()=>false})});
        assert.equal(count,0);
        await intercept(route);
        assert.equal(count,1);
        return response;
      },
      async waitForFunction(){},async evaluate(){return {url:od.url,text:fixture,challenge};}
    };
    const browser={async newContext(){return {async newPage(){return page;},
      async routeWebSocket(){},async route(_,handler){intercept=handler;},async close(){closed=true;}};}};
    const result=await capture(browser,od);
    assert.ok(closed);
    return result;
  }
  assert.equal((await simulate(200)).text,fixture);
  assert.equal((await simulate(200,true)).error,'blocked');
  assert.equal((await simulate(302)).error,'url_mismatch');
  assert.equal((await simulate(403)).error,'http_403');
  assert.equal((await simulate(429)).error,'http_429');
});
