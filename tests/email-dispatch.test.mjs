import test from 'node:test';import assert from 'node:assert/strict';
import {dispatchOne} from '../cloud/email-outbox.js';
test('provider I/O does not run inside the preference transaction',async()=>{
 const now=Date.now(),stamp=new Date(now),sub={subscription_id:'fixture-sub',monitor_id:'domain',verified:true,enabled:true,email:'fixture@example.invalid'};
 let transaction=false;const job={id:'1',event_id:'fixture-event',subscription_id:sub.subscription_id,target_id:'domain',attempts:0,expires_at:new Date(now+10000),payload:{id:'fixture-event'},idempotency_key:'fixture-key'};
 const row={id:'fixture-event',target_id:'domain',listing_id:'fixture-listing',observed_at:stamp,checked_at:stamp,last_check_at:stamp,last_successful_check_at:stamp,enabled:true,provenance:'production',source_url:'https://www.thisisourdomain.nl/en/locations/amsterdam-south-east/availability',monitor_status:'healthy_available',run_status:'healthy_available',type:'NEW_LISTING',data:{event_id:'fixture-event',listing_id:'fixture-listing',after:'available'},listing:{building_id:'od-amsterdam-south-east',availability_status:'available',observed_at:stamp},history:{listings:{'fixture-listing':{}}}};
 const {TARGETS}=await import('../outputs/Amsterdam-Housing-Watch/providers/registry.js');row.source_url=TARGETS.domain.applicationUrl;row.listing.building_id=TARGETS.domain.building_id;
 const client={async query(sql){if(sql==='BEGIN'){transaction=true;return {rows:[]};}if(['COMMIT','ROLLBACK'].includes(sql)){transaction=false;return {rows:[]};}
 if(sql.includes('pg_try_advisory_lock'))return {rows:[{locked:true}]};if(sql.includes('SELECT * FROM email_outbox'))return {rows:[job]};if(sql.includes('SELECT data FROM email_subscription_state'))return {rows:[{data:{subscriptions:[sub]}}]};if(sql.startsWith('SELECT e.*'))return {rows:[row]};if(sql.includes('SELECT used FROM email_budgets'))return {rows:[{used:0}]};return {rows:[],rowCount:1};},release(){}};
 let attempted=false;const result=await dispatchOne({connect:async()=>client},{enabled:true,qualifiedTargets:['domain'],dailyLimit:10,monthlyLimit:10,now,transport:async()=>{attempted=true;assert.equal(transaction,false,'No transaction may span provider I/O');return {status:'accepted',id:'fixture-receipt'};}});
 assert.equal(attempted,true);assert.equal(result.status,'accepted');assert.equal(transaction,false);
});
