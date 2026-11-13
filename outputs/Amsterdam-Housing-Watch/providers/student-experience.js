(function(root){
 'use strict';
 const clean=root.RentCafe.clean;
 const fail=message=>({error:'structure',message,plans:[]});
 const adapter={id:'student-experience',name:'Student Experience · Minervahaven',building:'Student Experience Amsterdam Minervahaven',building_id:'se-minervahaven',city:'Amsterdam',
  url:'https://studentexperience.com/studios?locationId=2&los=shortstay',discoverAll:true,
  allocation_mode:'first_come_first_served',speed_sensitive:true,monitor_priority:'high',
  matches(value){try {const u=new URL(value);return u.origin==='https://studentexperience.com'&&u.pathname==='/studios'&&u.searchParams.get('locationId')==='2'&&u.searchParams.get('los')==='shortstay'&&!u.searchParams.has('academicTermId');}catch{return false;}},
  targetNames(){return [];},
  parse(doc){
   if(/just a moment|access denied|verify you are human/i.test(doc.title))return {error:'verification',message:'Manual verification required',plans:[]};
   if(!doc.querySelector('#filterForm')||doc.querySelector('#shortstay-location option[selected]')?.getAttribute('value')!=='2')return fail('Minervahaven location not verified');
   const plans=[],ids=new Set();
   for(const card of doc.querySelectorAll('a.studio')){
    const location=clean(card.querySelector('.studio-title-location')?.textContent);
    if(!location)return fail('Studio location missing');
    if(location!=='Amsterdam Minervahaven')continue;
    const href=card.getAttribute('href');
    let u;
    try {u=new URL(href || '',this.url);} catch {return fail('Invalid studio URL');}
    const type=u.pathname.match(/^\/studio-types\/(\d+)$/)?.[1],term=u.searchParams.get('academicTermId');
    const name=clean(card.querySelector('.studio-title-type')?.textContent);
    if(u.origin!=='https://studentexperience.com'||u.username||u.password||!type||u.searchParams.getAll('academicTermId').length!==1||!/^\d+$/.test(term||'')||!name)return fail('Invalid type or academic term');
    const sourceId=type+'_'+term;if(ids.has(sourceId))return fail('Duplicate studio identity');ids.add(sourceId);
    const action=clean(card.querySelector('.button')?.textContent),text=clean(card.textContent);
    const no=/fully booked|sold out|no studios available/i.test(text),yes=action==='I want this studio'&&!card.querySelector('.button[disabled], .button[aria-disabled="true"]')&&card.getAttribute('aria-disabled')!=='true';
    const status=yes&&!no?'available':no&&!yes?'unavailable':'unknown';
    const termText=clean(Array.from(doc.querySelectorAll('#shortstay-term option')).find(o=>o.getAttribute('value')===term)?.textContent);
    const dateMatch=termText.match(/\((\d{2})-([A-Za-z]{3})-(\d{4})/);
    const month=dateMatch?['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].indexOf(dateMatch[2])+1:0;
    const availableDate=month?dateMatch[3]+'-'+String(month).padStart(2,'0')+'-'+dateMatch[1]:null;
    const rent=clean(card.querySelector('.studio-price-amount')?.textContent).replace(/\s*\/Month$/i,'');
    plans.push({sourceId,contractStart:availableDate,contractDuration:termText.match(/^(\d+ Months)/)?.[1] || null,availableDate:null,monitoringLevel:'advertisement',...root.RentCafe.measurements(clean(card.querySelector('.fa-ruler-combined')?.parentElement.textContent).match(/(\d+(?:[.,]\d+)?\s*[-–]\s*\d+(?:[.,]\d+)?)\s*m²/)?.[1]),furnished:/fully furnished/i.test(text)?true:null,depositRaw:clean(card.querySelector('.studio-price-deposit')?.textContent),roomTypeId:type,academicTermId:term,name,status,rent,priceLocale:'nl-NL',fromPrice:clean(card.querySelector('.studio-price-label')?.textContent)==='From',bookingUrl:u.href,evidence:action||'Availability not explicit',fingerprint:status});
   }
   // An empty/filtered page is not proof of an empty building.
   return plans.length?{error:null,plans,partial:plans.some(plan=>plan.status==='unknown')}:fail('No verified studio cards; live availability unknown');
  },
  normalize(plan,at){const l=root.HousingListing.fromFloorplan(this,plan,at);return {...l,
   contract_start:plan.contractStart || null,room_type_id:plan.roomTypeId || null,academic_term_id:plan.academicTermId || null,
   rent:plan.fromPrice?null:l.rent,rent_max:plan.fromPrice?null:l.rent_max,
   rent_basis:plan.fromPrice?'advertised_starting_price':'advertised_floorplan',
   booking_url:plan.bookingUrl || this.url,original_listing_url:plan.bookingUrl || this.url};},
  focus(){}
 };
 root.HousingProviders[adapter.id]=Object.freeze(adapter);
})(globalThis);
