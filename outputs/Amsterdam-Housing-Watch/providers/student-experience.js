(function(root){
 'use strict';
 const clean=root.RentCafe.clean;
 const fail=message=>({error:'structure',message,plans:[]});
 const officialOrigin='https://studentexperience.com';
 const positiveId=value=>/^[1-9]\d{0,19}$/.test(value ?? '');
 const soldOut=/^(?:(?:currently |temporarily )?(?:fully booked|sold out)(?: until [^.!]+)?|no studios available)[.!]?$/i;
 const remainingPattern=/^(?:only )?(\d+) studios? available[.!]?$/i;
 const hidden='[hidden], [aria-hidden="true"]';
 function visible(element){
  if(element.closest(hidden))return false;
  for(let node=element;node;node=node.parentElement){
   const style=node.getAttribute('style') || '';
   if(/(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse))\s*(?:!important\s*)?(?:;|$)/i.test(style))return false;
  }
  return true;
 }

 function readTerms(form){
  const terms=new Map();
  let selected=null;
  for(const option of form.querySelectorAll('#shortstay-term option')){
   const id=option.getAttribute('value');
   if(!id)continue;
   if(!positiveId(id)||terms.has(id))return null;
   terms.set(id,clean(option.textContent));
   if(option.hasAttribute('selected')){
    if(selected!==null)return null;
    selected=id;
   }
  }
  return {terms,selected};
 }

 function availability(card){
  const buttons=[...card.querySelectorAll('.button')].filter(visible);
  const button=buttons[0];
  const action=clean(button?.textContent);
  const bookingOffered=buttons.length===1&&action==='I want this studio'&&
   !button.closest('[disabled], [aria-disabled="true"]');
  const soldOutLabel=[...card.querySelectorAll('span, .badge, .button')].some(label=>
   visible(label)&&soldOut.test(clean(label.textContent)));
  const counts=[...card.querySelectorAll('.badge-wrap .badge')].filter(visible).map(label=>clean(label.textContent))
   .map(text=>text.match(remainingPattern)).filter(Boolean).map(match=>Number(match[1]));
  const ambiguous=buttons.length>1||counts.some(count=>!Number.isSafeInteger(count)||count!==counts[0]);
  const count=counts[0] ?? null;
  const no=soldOutLabel||count===0;
  const conflict=ambiguous||(bookingOffered&&no)||(count>0&&soldOutLabel);
  const status=conflict?'unknown':bookingOffered?'available':no?'unavailable':'unknown';
  return {status,remainingStudioCount:status==='unknown'?null:count,
   evidence:conflict?'Conflicting booking or remaining-count evidence':
    [action|| (soldOutLabel?'Sold out':'Availability not explicit'),
     count===null?null:'Remaining studios: '+count].filter(Boolean).join(' | ')};
 }

 function monthlyRent(card){
  const amounts=[...card.querySelectorAll('.studio-price-amount')].filter(visible);
  if(amounts.length!==1)return '';
  const monthly=clean(amounts[0].textContent).match(/^(€\s*((?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{2})?))\s*\/\s*month$/i);
  return monthly?.[1] || '';
 }

 function contractStart(termText){
  const date=termText.match(/\((\d{2})-([A-Za-z]{3})-(\d{4})/);
  if(!date)return null;
  const index=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].indexOf(date[2]);
  if(index===-1)return null;
  const iso=date[3]+'-'+String(index+1).padStart(2,'0')+'-'+date[1];
  const parsed=new Date(iso+'T00:00:00Z');
  return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===iso?iso:null;
 }
 const adapter={id:'student-experience',name:'Student Experience · Minervahaven',building:'Student Experience Amsterdam Minervahaven',building_id:'se-minervahaven',city:'Amsterdam',
  url:'https://studentexperience.com/studios?locationId=2&los=shortstay',discoverAll:true,
  allocation_mode:'first_come_first_served',speed_sensitive:true,monitor_priority:'high',
  matches(value){try {const u=new URL(value);return u.origin==='https://studentexperience.com'&&u.pathname==='/studios'&&u.searchParams.get('locationId')==='2'&&u.searchParams.get('los')==='shortstay'&&!u.searchParams.has('academicTermId');}catch{return false;}},
  targetNames(){return [];},
  // A complete card can justify a local check-page hint on a mixed page.
  // Never use this as a complete inventory report.
  reviewCards(result){
   if(!result.partial||result.error)return [];
   return result.plans.filter(p=>p.status==='available'&&Number.isSafeInteger(p.remainingStudioCount)&&
    p.remainingStudioCount>0&&positiveId(p.roomTypeId)&&positiveId(p.academicTermId)&&
    p.sourceId===p.roomTypeId+'_'+p.academicTermId&&
    p.bookingUrl===officialOrigin+'/studio-types/'+p.roomTypeId+'?los=shortstay&academicTermId='+p.academicTermId);
  },
  parse(doc){
   if(/just a moment|access denied|verify you are human/i.test(doc.title))return {error:'verification',message:'Manual verification required',plans:[]};
   const form=doc.querySelector('#filterForm');
   const locationOptions=form?.querySelectorAll('#shortstay-location option[selected]');
   if(locationOptions?.length!==1||locationOptions[0].getAttribute('value')!=='2')return fail('Minervahaven location not verified');
   const catalog=readTerms(form);
   if(!catalog)return fail('Ambiguous academic-term catalog');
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
    if(u.origin!==officialOrigin||u.username||u.password||!positiveId(type)||
       u.searchParams.getAll('academicTermId').length!==1||!positiveId(term)||!name||
       u.searchParams.getAll('los').length>1||
       (u.searchParams.has('los')&&u.searchParams.get('los')!=='shortstay'))return fail('Invalid type or academic term');
    if(catalog.selected&&term!==catalog.selected)return fail('Studio term does not match selected term');
    if(catalog.terms.size&&!catalog.terms.has(term))return fail('Studio term is absent from the page catalog');
    const sourceId=type+'_'+term;
    if(ids.has(sourceId))return fail('Duplicate studio identity');
    ids.add(sourceId);
    const {status,remainingStudioCount,evidence}=availability(card);
    const termText=catalog.terms.get(term) || '';
    const bookingUrl=new URL(u.pathname,officialOrigin);
    bookingUrl.searchParams.set('los','shortstay');
    bookingUrl.searchParams.set('academicTermId',term);
    const text=clean(card.textContent);
    const priceLabels=[...card.querySelectorAll('.studio-price-label')].filter(visible);
    const priceLabel=clean(priceLabels[0]?.textContent);
    const fromPrice=/^from$/i.test(priceLabel);
    const rent=priceLabels.length<=1&&(fromPrice||/^(?:monthly rent|rent)?$/i.test(priceLabel))?
     monthlyRent(card):'';
    plans.push({sourceId,roomTypeId:type,academicTermId:term,name,status,remainingStudioCount,evidence,
     contractStart:contractStart(termText),contractDuration:termText.match(/^(\d+ Months)/)?.[1] || null,
     availableDate:null,monitoringLevel:'advertisement',
     ...root.RentCafe.measurements(clean(card.querySelector('.fa-ruler-combined')?.parentElement.textContent).match(/(\d+(?:[.,]\d+)?\s*[-–]\s*\d+(?:[.,]\d+)?)\s*m²/)?.[1]),
     furnished:/fully furnished/i.test(text)?true:null,depositRaw:clean(card.querySelector('.studio-price-deposit')?.textContent),
     rent,priceLocale:'nl-NL',fromPrice,bookingUrl:bookingUrl.href,fingerprint:status});
   }
   // An empty/filtered page is not proof of an empty building.
   return plans.length?{error:null,plans,partial:plans.some(plan=>plan.status==='unknown'),
    academicTerms:[...catalog.terms].map(([id,label])=>({id,label})),selectedAcademicTermId:catalog.selected}:
    fail('No verified studio cards; live availability unknown');
  },
  normalize(plan,at){const l=root.HousingListing.fromFloorplan(this,plan,at);return {...l,
   remaining_studio_count:plan.remainingStudioCount ?? null,
   contract_start:plan.contractStart || null,room_type_id:plan.roomTypeId || null,academic_term_id:plan.academicTermId || null,
   rent:plan.fromPrice?null:l.rent,rent_max:plan.fromPrice?null:l.rent_max,
   rent_basis:plan.fromPrice?'advertised_starting_price':'advertised_floorplan',
   booking_url:plan.bookingUrl || this.url,original_listing_url:plan.bookingUrl || this.url};},
  focus(){}
 };
 root.HousingProviders[adapter.id]=Object.freeze(adapter);
})(globalThis);
