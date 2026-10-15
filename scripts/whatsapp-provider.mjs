import {normalizeWhatsAppNumber} from './whatsapp-phone.mjs';
import {officialLink,TARGETS} from '../outputs/Amsterdam-Housing-Watch/providers/registry.js';

// The only Twilio-specific module. Credentials stay on the relay, never in the extension.
export class TwilioWhatsAppProvider{
 constructor({accountSid,authToken,from,contentSid,verificationContentSid,fetchImpl=fetch}={}){
  this.config={accountSid,authToken,from,contentSid,verificationContentSid};this.fetchImpl=fetchImpl;
 }
 get configured(){
  const c=this.config;
  return /^AC[a-f0-9]{32}$/i.test(c.accountSid||'')&&!!c.authToken&&/^whatsapp:\+[1-9]\d{7,14}$/.test(c.from||'')&&/^HX[a-f0-9]{32}$/i.test(c.contentSid||'')&&/^HX[a-f0-9]{32}$/i.test(c.verificationContentSid||'');
 }
 async sendTemplate(number,contentSid,variables){
  if(!this.configured)throw Error('WhatsApp delivery is not configured');
  const to=normalizeWhatsAppNumber(number),c=this.config;
  let response;
  try{response=await this.fetchImpl(`https://api.twilio.com/2010-04-01/Accounts/${c.accountSid}/Messages.json`,{
   method:'POST',headers:{Authorization:`Basic ${Buffer.from(`${c.accountSid}:${c.authToken}`).toString('base64')}`,'Content-Type':'application/x-www-form-urlencoded'},
   body:new URLSearchParams({From:c.from,To:`whatsapp:${to}`,ContentSid:contentSid,ContentVariables:JSON.stringify(variables)}).toString(),signal:AbortSignal.timeout(12000)
  });}catch{throw Error('WhatsApp provider network failure; outcome uncertain');}
  const body=await response.json().catch(()=>({}));
  if(!response.ok||!/^SM[a-f0-9]{32}$/i.test(body.sid||'')||['failed','undelivered'].includes(body.status)){
   const code=Number.isSafeInteger(body.code)?` (code ${body.code})`:'';
   throw Error(`WhatsApp provider HTTP ${response.status}${code}`);
  }
  return {accepted:true,id:body.sid}; // API acceptance, not proof of inbox delivery.
 }
 sendVerification({number,code}){return this.sendTemplate(number,this.config.verificationContentSid,{'1':code});}
 variables(event,test=false){
  const target=TARGETS[event.monitor_id],url=officialLink(event.propertyUrl,event.monitor_id);
  if(!target||!url)throw Error('Missing official property URL');
  const applicationUrl=officialLink(event.applicationUrl,event.monitor_id)||target.applicationUrl;
  const text=value=>String(value).replace(/[\r\n\t]+/g,' ').slice(0,500);
  return {'1':test?'TEST / DEVELOPMENT':'HOUSING UPDATE','2':text(event.property||target.name),'3':text(event.roomType||'Not yet verified'),
   '4':test?'TEST ONLY — no real availability detected':'Availability detected — confirm on official website',
   '5':Number.isFinite(event.rent)?`Verified EUR ${event.rent}`:'Not yet verified','6':text(event.eligibility||'Check official eligibility requirements'),
   '7':url,'8':applicationUrl,'9':event.detectedAt};
 }
 async sendAvailability(event,subscription){return this.sendTemplate(subscription.whatsapp_number,this.config.contentSid,this.variables(event));}
 async sendTest(event,subscription){return this.sendTemplate(subscription.whatsapp_number,this.config.contentSid,this.variables(event,true));}
}
