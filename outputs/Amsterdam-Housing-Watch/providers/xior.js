(function(root){
 'use strict';
 const clean=root.RentCafe.clean,cache=new WeakMap();
 const fail=(message,error='structure')=>({error,message,plans:[]});
 const shown=e=>!!e&&!e.hidden&&!/display\s*:\s*none/.test(e.getAttribute('style') || '');
 function verificationVisible(doc){
  return !!doc.querySelector('#yardi-modal .js-yardi-turnstile-wrap')?.getClientRects?.().length;
 }
 function official(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&/^[a-z0-9-]+\.securerc\.co\.uk$/.test(u.hostname)&&/^\d+$/.test(u.searchParams.get('UnitID') || '')?u:null;}catch{return null;}}
 function metadata(doc,id,name){
 const block=doc.getElementById('room-features-list-'+id)?.closest('.rooms-slider-content'),text=clean(block?.textContent),area=clean(block?.querySelector('.key-info-list')?.textContent).match(/(\d+(?:[.,]\d+)?(?:\s*[-–]\s*\d+(?:[.,]\d+)?)?)m2/);
 return {...root.RentCafe.measurements(area?.[1]),capacity:/Allow 2 persons/.test(text)?2:null,
 furnished:/unfurnished/i.test(name)?false:/fully furnished/i.test(text)?true:null,privateBathroom:/Private bathroom/i.test(text)?true:null,
 privateKitchen:/Self-contained unit/.test(text)&&/Full kitchen/.test(text)?true:null};
 }
 for(const [slug,title] of [['brinktoren','Brinktoren'],['karspeldreef','Karspeldreef'],['naritaweg','Naritaweg']]){
 const adapter={id:'xior-'+slug,provider:'xior',building_id:'xior-'+slug,building:'Xior '+title,name:'Xior · '+title,city:'Amsterdam',
 url:`https://www.xiorstudenthousing.eu/netherlands/amsterdam/${slug}-student-accommodation/`,
 allocation_mode:'direct_reservation',release_pattern:'rolling',speed_sensitive:true,monitor_priority:'high',discoverAll:true,available_state_verification:'UNVERIFIED',
 matches(value){try{const a=new URL(value),b=new URL(this.url);return a.origin===b.origin&&a.pathname===b.pathname;}catch{return false;}},targetNames(){return [];},
 async prepare(doc){
 const open=doc.querySelector('a.js-open-yardi-booking');if(!open||clean(open.textContent).toLowerCase()!=='check availability')return;
 open.click();const next=doc.querySelector('#yardi-modal-form button.js-yardi-next[data-current-step="1"]');if(!next||next.type!=='button'||verificationVisible(doc))return;
 const inputs=Array.from(doc.querySelectorAll('#yardi-modal-form input[name="room_type"][data-room-id]'));
 const collected=new Map(),complete=new Set();cache.set(doc,{running:true,collected,complete});
 try{for(const input of inputs){
 if(input.disabled){complete.add(input.getAttribute('data-room-id'));continue;}
 const back=doc.querySelector('.js-yardi-back');if(shown(back))back.click();input.click();
 // Never solve verification or force a disabled Next button.
 if(verificationVisible(doc)||next.disabled||clean(next.textContent)!=='Next'||!shown(next))break;
 next.click();const until=Date.now()+12000;let result;
 do{await new Promise(resolve=>setTimeout(resolve,250));result=this.parseDOM(doc);
 if(result.error||clean(next.textContent)!=='Loading...'&&(result.plans.some(p=>p.entityType==='unit')||input.disabled))break;
 }while(Date.now()<until);
 if(result.error)break;
 for(const p of result.plans)if(p.status!=='unknown')collected.set(p.sourceId,p);
 const id=input.getAttribute('data-room-id');
 if(input.disabled||result.plans.some(p=>p.entityType==='unit'&&p.roomTypeId===id))complete.add(id);else break;
 }}finally{cache.get(doc).running=false;}
 },
 // Only read a result already displayed by the official UI. No query,
 // form submission, cached unit list or verification token is needed here.
 manualSelection(doc){
  const form=doc.querySelector('#yardi-modal-form');
  if(!form||[...form.querySelectorAll('[data-step="2"],[data-step="fullybooked"]')].some(e=>e.getClientRects?.().length))return null;
  const input=form.querySelector('input[name="room_type"]:checked');
  return input&&!input.disabled?input.getAttribute('data-room-id'):null;
 },
 manualResult(doc,requested){
  const result=this.parseDOM(doc);
  if(result.error)return result;
  const types=result.plans.filter(p=>!p.entityType);
  const units=result.plans.filter(p=>p.entityType==='unit');
  const step=doc.querySelector('#yardi-modal-form [data-step="2"]');
  const selected=doc.querySelector('#yardi-modal-form input[name="room_type"]:checked')?.getAttribute('data-room-id');
  if(!requested||!types.some(t=>t.sourceId===requested))return fail('Missing room selection','verification');
  const visibleUnits=requested===selected&&step?.getClientRects?.().length&&units.length&&
    units.every(p=>p.roomTypeId===selected&&p.providerListingId&&
      [...step.querySelectorAll('input[name="selected_room"]')].some(input=>
       input.value===p.providerListingId&&!input.disabled&&input.closest('label')?.getClientRects?.().length));
  const sold=doc.querySelector('#yardi-modal-form [data-step="fullybooked"] .modal-fullybooked__text');
  const visibleSold=sold?.getClientRects?.().length&&/fully booked at the moment/i.test(clean(sold.textContent))&&
    types.every(p=>p.status==='unavailable');
  if(!visibleUnits&&!visibleSold)return fail('Waiting for an official availability result','verification');
  if(units.length&&!visibleUnits)return fail('Room selection changed','verification');
  return {...result,plans:result.plans.map(p=>({...p,bookingUrl:this.url})),
    partial:types.some(p=>p.status==='unknown'),complete_unit_types:[]};
 },
 reviewCards(result){
  if(result.error||!result.partial)return [];
  return result.plans.filter(p=>p.status==='available'&&!p.entityType&&
   result.plans.some(u=>u.entityType==='unit'&&u.roomTypeId===p.sourceId&&u.providerListingId))
   .map(p=>({...p,bookingUrl:this.url}));
 },
 parseDOM(doc){
 if(/just a moment|access denied|verify you are human/i.test(doc.title))return fail('Manual verification required','verification');
 const form=doc.querySelector('#yardi-modal-form');if(!form)return fail('No published room selector','not-released');
 if(verificationVisible(doc))return fail('Manual verification required','verification');
 const error=clean(form.querySelector('.modal-error')?.textContent);
 if(error&&/connection error/i.test(error))return fail(error,'network');
 if(error&&!/no rooms available/i.test(error))return fail(error,'request');
 const step2=form.querySelector('[data-step="2"]');
 // Official code uses jQuery show/hide, not modal-step--active.
 const loaded=!!step2&&shown(step2)&&(step2.getAttribute('style')?.includes('display')||step2.classList.contains('modal-step--active'));
 const selected=form.querySelector('input[name="room_type"]:checked')?.getAttribute('data-room-id');
 const plans=[],ids=new Set();
 for(const input of form.querySelectorAll('input[name="room_type"][data-room-id]')){
 const card=input.closest('label'),id=input.getAttribute('data-room-id'),name=clean(card?.querySelector('.modal-room-name')?.textContent);
 if(!name||!/^\d+$/.test(id || '')||ids.has(id))return fail('Invalid or duplicate room type');ids.add(id);
 const no=input.disabled&&clean(card.querySelector('.modal-room-unavailable-badge')?.textContent)==='Not available';
 const rooms=loaded&&!no?Array.from(form.querySelectorAll('input[name="selected_room"][data-apply-url]')).filter(e=>e.getAttribute('data-room-id')?e.getAttribute('data-room-id')===id:selected===id):[];
 const valid=rooms.map(e=>({e,url:official(e.getAttribute('data-apply-url'))})).filter(x=>x.url&&!x.e.disabled);
 const p={sourceId:id,name,status:no?'unavailable':valid.length?'available':'unknown',...metadata(doc,id,name),
 rent:clean(card.querySelector('.modal-room-price')?.textContent).replace(/^From\s*/,'').replace(/\s*pm$/,''),priceLocale:'nl-NL',fromPrice:true,
 bookingUrl:valid[0]?.url.href || this.url,providerListingId:null,evidence:no?'Not available':valid.length?'Official room list loaded':'Availability query not confirmed',fingerprint:no?'unavailable':valid.map(x=>x.url.searchParams.get('UnitID')).sort().join(',')};plans.push(p);
 for(const {e,url} of valid){if(e.hasAttribute('data-room-id'))continue; // old templates are not native unit rows
 const native=url.searchParams.get('UnitID'),row=e.closest('label'),value=clean(row?.querySelector('.modal-room-option__detail--room .modal-room-option__text')?.textContent);
 if(!row||!/^\d+$/.test(e.value || e.getAttribute('value') || '')||String(e.value || e.getAttribute('value'))!==native)return fail('Unit identity mismatch');
 plans.push({...p,sourceId:'unit_'+native,roomTypeId:id,roomTypeName:name,name:name+' · '+(value || native),entityType:'unit',providerListingId:native,roomNumber:value&&value!==name?value:null,
 ...root.RentCafe.measurements(clean(row.querySelector('.modal-room-option__detail--size .modal-room-option__text')?.textContent)),
 rent:'€ '+clean(row.querySelector('.modal-room-option__detail--price .modal-room-option__text')?.textContent),fromPrice:false,bookingUrl:url.href,availableDate:(()=>{const raw=clean(row.querySelector('.modal-room-option__detail--date .modal-room-option__text')?.textContent);return /^\d{4}-\d{2}-\d{2}$/.test(raw)&&Number.isFinite(Date.parse(raw))&&new Date(raw).toISOString().slice(0,10)===raw?raw:null;})()});
 }
 }
 return plans.length?{error:null,plans}:fail('No verified room types');
 },
 parse(doc){const result=this.parseDOM(doc),saved=cache.get(doc);if(result.error||!saved)return result;
 const merged=new Map(result.plans.map(p=>[p.sourceId,p]));for(const [id,p] of saved.collected)if(!merged.has(id)||merged.get(id).status==='unknown')merged.set(id,p);
 return {...result,plans:[...merged.values()],complete_unit_types:[...saved.complete],partial:saved.running||result.plans.filter(p=>!p.entityType).some(p=>!saved.complete.has(p.sourceId)&&p.status==='unknown')};
 },
 normalize(plan,at){const l=root.HousingListing.fromFloorplan(this,plan,at);return {...l,provider:'xior',monitor_id:this.id,
 listing_id:'xior:'+slug+':'+(plan.entityType==='unit'?'unit:'+plan.providerListingId:'floorplan:'+plan.sourceId),
 rent:plan.fromPrice||l.rent===0?null:l.rent,rent_min:l.rent_min===0?null:l.rent_min,rent_max:plan.fromPrice||l.rent_max===0?null:l.rent_max,rent_basis:plan.fromPrice?'advertised_starting_price':'observed_unit',
 provider_listing_id:plan.providerListingId || null,booking_url:plan.bookingUrl || this.url,release_pattern:'rolling',original_listing_url:plan.bookingUrl || this.url};},focus(){}
 };root.HousingProviders[adapter.id]=Object.freeze(adapter);
 }
})(globalThis);
