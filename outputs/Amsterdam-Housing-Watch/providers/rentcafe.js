// Shared read-only RentCafe helpers; provider selectors live in separate adapters.
(function(root) {
  "use strict";
  const clean = value => String(value || "").replace(/\s+/g, " ").trim();
  const negative = /get notified|notify me|contact for availability|no (?:apartments?|units?) available|not available|unavailable|sold out|waitlist|waiting list|0 (?:apartments?|units?) available/i;
  const positive = /^(?:apply now|select(?: (?:an? )?(?:apartment|unit))?|view (?:available )?(?:apartments?|units?)|view availability|available now|check availability(?: [1-9]\d*)?|(?:[1-9]\d*\s+)?(?:apartments?|units?)?\s*available(?:\s*now)?|\d+\s+available)$/i;
  function explicitHidden(node, boundary) {
    for (let e = node; e && e !== boundary; e = e.parentElement) {
      // A whole inactive OurDomain tab is valid data. Ignore only hidden controls
      // inside it; don't use computed visibility of ancestors outside the card.
      if (e.hidden || e.getAttribute("aria-hidden") === "true" || /display\s*:\s*none|visibility\s*:\s*hidden/i.test(e.getAttribute("style") || "") || e.classList.contains("hidden")) return true;
    }
    return false;
  }
  function inspectAvailability(cell, boundary) {
    if (!cell) return {status:"unknown", evidence:"Availability 区域缺失", fingerprint:"missing-availability"};
    const controls = Array.from(cell.querySelectorAll("button, a, input[type=button], input[type=submit]"))
      .filter(e => !explicitHidden(e, boundary) && !e.disabled && e.getAttribute("aria-disabled") !== "true")
      .map(e => ({text:clean(e.textContent || e.value), href:e.getAttribute("href") || "", notify:e.getAttribute("data-function") === "contactUsLink"}));
    const labels = controls.map(c => c.text);
    const evidence = clean(labels.join(" | ") || cell.textContent).slice(0, 350);
    const active = controls.filter(c => !c.notify && !negative.test(c.text) && positive.test(c.text));
    const no = controls.some(c => c.notify || negative.test(c.text));
    // Conflicting controls are a schema-change alert, never an invented vacancy.
    let status = active.length && no ? "unknown" : active.length ? "available" : no ? "unavailable" : "unknown";
    if (!controls.length && negative.test(evidence)) status = "unavailable";
    const fingerprint = JSON.stringify({status, controls:controls.map(c => ({text:c.text, href:c.href.split("#")[0]})), evidence});
    return {status, evidence, fingerprint};
  }
  function page(doc) {
    const pageTitle = clean(doc.title);
    const body = clean(doc.body?.textContent).slice(0, 12000);
    if (/just a moment|attention required|access denied|verify you are human|security verification/i.test(pageTitle) || (!doc.getElementById("floorPlanDataContainer") && /verify you are human|checking your browser|enable javascript and cookies|cloudflare|access denied/i.test(body))) {
      return {error:"verification", message:"网站验证或访问限制：请打开监测页手动处理，再点击恢复。", plans:[]};
    }
    const container = doc.getElementById("floorPlanDataContainer");
    if (!container) return {error:"structure", message:"未找到房型列表，不能判断空房。", plans:[]};
    return {container};
  }
  root.HousingProviders = Object.create(null);
  root.RentCafe = {clean, inspectAvailability, page};
})(globalThis);
// Public unit pages are fetched only from an already observed floorplan action.
(function(root){
 const clean=root.RentCafe.clean;
 function measurements(raw){const m=clean(raw).replace(/-\s*to\s*/gi,'-').match(/^(\d+(?:[.,]\d+)?)(?:\s*[-–]\s*(\d+(?:[.,]\d+)?))?(?:\s*m[²2])?$/);if(!m)return {};
 const low=Number(m[1].replace(',','.')),high=m[2]?Number(m[2].replace(',','.')):low;return low<=high?{size:low===high?low:null,sizeMin:low,sizeMax:high}:{};}
 function bookingPage(node,base){
 const action=node?.getAttribute('onclick') || '',direct=node?.getAttribute('href');
 if(direct){try{const u=new URL(direct,base);if(u.origin===new URL(base).origin&&u.pathname.endsWith('/availableunits.aspx'))return u.href;}catch{}}
 const property=action.match(/availableunits\.aspx\?myOlePropertyId=(\d+)/)?.[1],floor=action.match(/floorPlans=(\d+)/)?.[1];
 if(!property||!floor)return null;
 const u=new URL('availableunits.aspx',base);u.searchParams.set('myOlePropertyId',property);u.searchParams.set('floorPlans',floor);return u.href;
 }
 function parseUnits(doc,parent,url){
 const table=doc.querySelector('table.availableUnits[id="divFPH_'+parent.sourceId+'"]');
 if(!table)throw Error('Unit table missing; not an empty inventory');
 const rows=Array.from(table.querySelectorAll('tr.AvailUnitRow')),ids=new Set();
 return rows.map(row=>{const id=row.id.match(/^unitrow_(\d+)$/)?.[1],button=row.querySelector('.UnitSelect');
 if(!id||ids.has(id)||!button||button.disabled)throw Error('Invalid unit row');ids.add(id);
 const date=clean(row.querySelector('[data-label="Date Available"]')?.textContent);const exact=date.match(/^(\d{2})-(\d{2})-(\d{4})$/);
 return {...parent,priceLocale:'nl-NL',sourceId:'unit_'+id,roomTypeId:parent.sourceId,entityType:'unit',providerListingId:id,
 roomNumber:clean(row.querySelector('[data-label="Apartment"]')?.textContent).replace(/^#/,''),
 name:parent.name+' · '+clean(row.querySelector('[data-label="Apartment"]')?.textContent),roomTypeName:parent.name,
 ...measurements(row.querySelector('[data-label="Sq.M."]')?.textContent),rent:clean(row.querySelector('[data-label="Rent"]')?.textContent),
 depositRaw:clean(row.querySelector('[data-label="Deposit"]')?.textContent),availableDate:exact?`${exact[3]}-${exact[2]}-${exact[1]}`:null,
 status:'available',bookingUrl:url+'#unitrow_'+id,detailUrl:url+'#unitrow_'+id,evidence:'Official available unit row',fingerprint:id};});
 }
 async function enrich(doc,result,adapter,fetcher=globalThis.fetch){
 if(result.error)return result;const plans=[...result.plans],complete=[],requests=[];
 for(const plan of result.plans){
 if(plan.status==='unavailable'){complete.push(plan.sourceId);continue;}
 if(plan.status!=='available'||!plan.bookingUrl)continue;
 const start=new Date().toISOString(),request={url:plan.bookingUrl,at:start,http_status:null,success:false};requests.push(request);
 try{const response=await fetcher(plan.bookingUrl,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(12000)});
 request.http_status=response.status;request.success=response.ok;
 if([401,403,429].includes(response.status))return {...result,plans:[],requests,error:'verification',partial:true};
 if(!response.ok)throw Error('HTTP '+response.status);
 const parsed=new DOMParser().parseFromString(await response.text(),'text/html');const units=parseUnits(parsed,plan,plan.bookingUrl);
 plans.push(...units);complete.push(plan.sourceId);request.units=units.length;
 }catch(e){request.success=false;request.error=String(e.message || e);}
 }
 return {...result,plans,complete_unit_types:complete,requests,partial:requests.some(r=>!r.success)};
 }
 root.RentCafe.measurements=measurements;root.RentCafe.bookingPage=bookingPage;root.RentCafe.parseUnits=parseUnits;root.RentCafe.enrich=enrich;
})(globalThis);
