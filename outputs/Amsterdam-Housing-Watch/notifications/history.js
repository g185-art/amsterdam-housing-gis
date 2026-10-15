import {availabilityEvent} from './service.js';
// Consume committed events only. Never reconstruct notifications from stored snapshots.
export async function notifyHistory(recorded,targetId,service,rules={},now=Date.now()) {
 const state=recorded.state,coverage=state.coverage.at(-1);
 if(coverage?.status!=='ok')return [];
 const receipts=[];
 for(const change of recorded.events){
  if(!['NEW_LISTING','LISTING_RETURNED'].includes(change.type))continue;
  const age=now-Date.parse(change.observed_at);
  const record=state.listings[change.listing_id],listing=record?.listing;
  if(!Number.isFinite(age)||age<0||age>180000||record.uncertain_since||!listing||listing.availability_status!=='available'||listing.observed_at!==change.observed_at)continue;
  if(rules.roomTypes && !rules.roomTypes.includes(listing.room_type))continue;
  const event={...availabilityEvent(listing,targetId,change.observed_at),id:change.event_id,monitor_id:targetId};
  receipts.push(...await service.dispatch(event,rules));
 }
 return receipts;
}
export class LocalEmailTransport {
 constructor(path='/email'){this.path=path;}
 async send(event){
  const response=await fetch('http://127.0.0.1:8767'+this.path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(event),signal:AbortSignal.timeout(15000)});
  if(this.path==='/whatsapp'&&response.status===503){
   const body=await response.json().catch(()=>({}));
   if(body.error==='WhatsApp delivery is not configured')return {configured:false};
  }
  if(!response.ok)throw Error(`${this.path==='/email'?'Email':'WhatsApp'} relay HTTP ${response.status}`);
  return response.json();
 }
}
export class LocalWhatsAppTransport extends LocalEmailTransport{
 constructor(){super('/whatsapp');}
}
