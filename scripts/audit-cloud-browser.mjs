import {configuration} from '../cloud/config.js';import {transport} from '../cloud/transport.js';import {classify} from '../cloud/store.js';import fs from 'node:fs/promises';
const collector=transport(),checks=[];
try{for(const target of configuration({}).targets.filter(t=>t.id.startsWith('xior-'))){const at=new Date().toISOString();const r=await collector.check(target,{signal:AbortSignal.timeout(60000)});checks.push({target:target.id,at,transport:'headless_chromium',status:classify(r),error:r.message || null,http_status:r.http_status ?? r.requests?.[0]?.http_status ?? null,room_types:r.plans?.filter(p=>p.entityType!=='unit').length ?? null,units:r.plans?.filter(p=>p.entityType==='unit').length ?? null});}}
finally{await collector.close();}
await fs.mkdir('work/cloud',{recursive:true});await fs.writeFile('work/cloud/browser-audit.json',JSON.stringify(checks,null,2));console.log(JSON.stringify(checks,null,2));
