import {officialLink,TARGETS} from '../providers/registry.js';
// Only explicitly sourced numerical rent belongs in outbound alerts.
export function availabilityEvent(listing,targetId,detectedAt=new Date(Date.now()).toISOString()){
 const target=TARGETS[targetId];if(!target)throw Error('Unknown notification target');
 return {id:`${listing.listing_id}:${detectedAt}`,type:'AVAILABILITY_DETECTED',provider:listing.provider,property:listing.building || target.name,
 roomType:listing.room_type || null,rent:listing.field_status?.rent==='VERIFIED'?listing.rent:null,
 availability:listing.availability_status,eligibility:listing.eligibility || null,
 propertyUrl:officialLink(listing.original_listing_url,targetId) || target.applicationUrl,
 applicationUrl:officialLink(listing.booking_url,targetId) || target.applicationUrl,detectedAt};
}
export function matches(event,rules={}){
 return event.availability==='available'&&(!rules.providers?.length||rules.providers.includes(event.provider))&&
 (rules.maxRent==null||Number.isFinite(event.rent)&&event.rent<=rules.maxRent);
}
export class DeliveryChannel{
 constructor(name,{transport=null,enabled=false}={}){this.name=name;this.transport=transport;this.enabled=enabled;}
 get status(){return !this.transport?'not-configured':this.enabled?'enabled':'disabled';}
 async send(event){if(this.status!=='enabled')return {channel:this.name,status:this.status};
 try{const receipt=await this.transport.send(event);if(receipt?.status==='skipped'&&receipt.reason==='no_recipients')return {channel:this.name,status:'skipped',reason:'no_recipients'};if(receipt?.accepted!==true)throw Error('Delivery was not acknowledged');return {channel:this.name,status:'accepted',receiptId:receipt.id || null};}
 catch(error){return {channel:this.name,status:'failed',error:String(error.message || error)};}}
}
export class EmailChannel extends DeliveryChannel{constructor(config){super('email',config);}}
export class WhatsAppChannel extends DeliveryChannel{constructor(config){super('whatsapp',config);}}
export class NotificationService{
 constructor(channels=[new EmailChannel(),new WhatsAppChannel()]){this.channels=channels;}
 statuses(){return this.channels.map(c=>({channel:c.name,status:c.status}));}
 async dispatch(event,rules={}){if(!matches(event,rules))return [];return Promise.all(this.channels.map(c=>c.send(event)));}
}
export const notifications=new NotificationService();
export function formatAvailability(event){
 return [event.provider,event.property,event.roomType,`Availability: ${event.availability}`,
 Number.isFinite(event.rent)?`Verified rent: EUR ${event.rent}`:'Rent: not yet verified',
 `Eligibility: ${event.eligibility || 'Check the official requirements'}`,
 event.propertyUrl,event.applicationUrl,event.detectedAt].filter(Boolean).join('\n');
}
