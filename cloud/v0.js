// Read-only projection of the cloud stream. Never imports browser collectors.
import fs from 'node:fs/promises';
import {TARGETS} from '../outputs/Amsterdam-Housing-Watch/providers/registry.js';
import {projectV0} from '../outputs/Amsterdam-Housing-Watch/model/v0-projection.js';
import {validateV0,validateCurrentAvailabilityV0} from '../outputs/Amsterdam-Housing-Watch/model/data-contract-v0.js';
import {validateSnapshot} from '../outputs/Amsterdam-Housing-Watch/model/website-client.js';
// Requires reviewed deployment evidence to change; HTTP success is not qualification.
export const QUALIFIED_CLOUD_TARGETS=Object.freeze([]);
const timestamp=v=>v==null?null:new Date(v).toISOString();
const fresh=(v,now,limit)=>v!=null&&Number.isFinite(new Date(v).getTime())&&now-new Date(v).getTime()>=0&&now-new Date(v).getTime()<=limit;
const unique=(rows,key)=>{if(new Set(rows.map(r=>r[key])).size!==rows.length)throw Error('Duplicate '+key);};
export function projectCloudV0({properties,buildings,monitors,events,now=Date.now(),qualifiedTargets=QUALIFIED_CLOUD_TARGETS}){
 unique(properties,'id');unique(buildings,'id');unique(monitors,'target_id');unique(events,'id');
 const canonical=new Map(properties.map(p=>[p.id,p]));
 for(const b of buildings){if(!canonical.has(b.id)||b.data.id!==b.id||b.provider!==canonical.get(b.id).provider||b.data.provider!==b.provider)throw Error('Invalid building identity');canonical.set(b.id,b.data);}
 const histories={},stateById=new Map();
 for(const m of monitors){const t=TARGETS[m.target_id];if(!t?.active||!t.monitoringSupported||t.building_id!==m.building_id||!buildings.some(b=>b.id===m.building_id))throw Error('Invalid monitor join');
  if(!['healthy_available','healthy_no_availability','network_error','parser_error','unverified','disabled'].includes(m.status)||typeof m.enabled!=='boolean'||!Number.isInteger(m.interval_ms)||m.interval_ms<60000)throw Error('Invalid monitor state');
  stateById.set(m.target_id,m);histories[m.target_id]={...structuredClone(m.history),events:[]};
 }
 for(const e of events){
  if(!histories[e.target_id]||e.data.event_id!==e.id||e.data.listing_id!==e.listing_id||e.data.type!==e.type||![e.target_id,TARGETS[e.target_id]?.provider].includes(e.data.provider))throw Error('Invalid history join');
  // Cloud aliases duplicate the original reducer event and are not V0 enum values.
  if(['BECAME_AVAILABLE','BECAME_UNAVAILABLE'].includes(e.type))continue;
  if(!histories[e.target_id].listings[e.listing_id])throw Error('Unresolved history listing');
  histories[e.target_id].events.push(e.data);
 }
 const result=projectV0({properties:[...canonical.values()],targets:TARGETS,histories,now});
 result.monitorStatus=result.monitorStatus.map(base=>{
  const m=stateById.get(base.monitor_id),threshold=Math.max(180000,(m?.interval_ms||60000)*2.5);
  const records=Object.values(histories[base.monitor_id]?.listings||{});
  const failed=m&&['network_error','parser_error'].includes(m.status);
  const stale=m&&m.last_check_at!=null&&(!fresh(m.last_check_at,now,threshold)||m.status.startsWith('healthy_')&&!fresh(m.last_successful_check_at,now,threshold));
  const observed=records.filter(r=>r.listing.observed_at===timestamp(m?.last_check_at));
  const proven=m?.status.startsWith('healthy_')&&qualifiedTargets.includes(base.monitor_id)&&TARGETS[base.monitor_id].status!=='experimental'&&observed.length>0&&observed.every(r=>['available','unavailable'].includes(r.listing.availability_status)&&!r.uncertain_since&&!r.source_missing_since);
  const status=!m||!m.enabled||m.status==='disabled'?'OFFLINE':failed||stale?'ERROR':proven?'VERIFIED':'EXPERIMENTAL';
  return validateV0('MonitorStatus',{...base,status,last_checked:timestamp(m?.last_check_at),last_success:timestamp(m?.last_successful_check_at),freshness_threshold_ms:threshold,reason:status==='OFFLINE'?'Cloud monitor inactive or not configured':status==='ERROR'?'Cloud observation failed or expired':status==='EXPERIMENTAL'?'Cloud source coverage or deployment reliability not qualified':null});
 });
 const byMonitor=new Map(result.monitorStatus.map(m=>[m.monitor_id,m]));
 result.listings=result.listings.map(l=>{
  const m=byMonitor.get(l.monitor_id),record=histories[l.monitor_id].listings[l.listing_id];
  const eligible=m.status==='VERIFIED'&&!record.uncertain_since&&!record.source_missing_since&&fresh(l.observed_at,now,m.freshness_threshold_ms)&&Date.parse(l.observed_at)>=Date.parse(m.last_checked);
  return validateCurrentAvailabilityV0({...l,observation_fresh:eligible,current_available:eligible&&l.availability_status==='available'},m);
 });
 return validateSnapshot(result);
}
export async function readCloudV0(pool,{now=Date.now()}={}){
 const properties=JSON.parse(await fs.readFile(new URL('../data/processed/student_housing_buildings.json',import.meta.url),'utf8')).buildings;
 const client=await pool.connect();
 try{
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const buildings=(await client.query('SELECT id,provider,data FROM buildings ORDER BY id')).rows;
  const monitors=(await client.query('SELECT * FROM monitor_state ORDER BY target_id')).rows;
  const events=(await client.query('SELECT * FROM availability_events ORDER BY target_id,observed_at,id')).rows;
  const result=projectCloudV0({properties,buildings,monitors,events,now});
  if(Buffer.byteLength(JSON.stringify(result))>64*1024*1024)throw Error('Snapshot exceeds safe limit');
  await client.query('COMMIT');return result;
 }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
}
