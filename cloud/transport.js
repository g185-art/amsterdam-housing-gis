import fs from 'node:fs/promises';import {DOMParser} from 'linkedom';
import {chromium} from 'playwright';
import {getProvider} from '../outputs/Amsterdam-Housing-Watch/providers/index.js';
import {DEFAULT_RESPONSE_BYTES,readBoundedResponse,retryAfterDelay} from './refresh-policy.js';
globalThis.DOMParser=DOMParser;
const root=new URL('../outputs/Amsterdam-Housing-Watch/',import.meta.url);
const manifest=JSON.parse(await fs.readFile(new URL('manifest.json',root)));
const scripts=await Promise.all(manifest.content_scripts[0].js.filter(f=>f!=='content.js').map(f=>fs.readFile(new URL(f,root),'utf8')));
const productionCollectors=new WeakMap();
export const isProductionCollector=collector=>productionCollectors.get(collector)===collector?.check;
export function transport(options){
 const {fetcher=fetch,launcher=chromium}=options||{};
 let browserTask;
 const collector={async check(target,{signal,maxRequests=8,allowedUrls,maxResponseBytes=DEFAULT_RESPONSE_BYTES,requestBudget}={}){
 signal?.throwIfAborted();
 if(!Number.isInteger(maxRequests)||maxRequests<1||maxRequests>100)throw Error('Invalid source request limit');
 if(!Number.isSafeInteger(maxResponseBytes)||maxResponseBytes<1||maxResponseBytes>16*1024*1024)throw Error('Invalid response byte limit');
 if(requestBudget&&(!Number.isSafeInteger(requestBudget.remaining)||requestBudget.remaining<0))throw Error('Invalid shared request limit');
 let count=0,exhausted=false;
 const permit=()=>{
  if(signal?.aborted)return false;
 if(count>=maxRequests||requestBudget?.remaining===0){exhausted=true;return false;}
  count++;
 if(requestBudget)requestBudget.remaining--;
  return true;
 };
 const boundedResult=result=>exhausted?{...result,error:'verification',message:'Source request budget exhausted',plans:[]}:result;
 const adapter=getProvider(target.id);
 if(target.mode==='http'){
 const requests=[];
 let retryAfterMs=null;
 const request=async(url,options={})=>{const at=new Date().toISOString();let entry;try{if(allowedUrls&&!allowedUrls.has(new URL(url).href))throw Error('Source URL outside approved scope');if(!permit())throw Error('Request budget or cancellation');const r=await fetcher(url,{...options,redirect:'manual',headers:{'User-Agent':'AmsterdamHousingMonitor/1.0',...options.headers},signal:AbortSignal.any([...(signal?[signal]:[]),AbortSignal.timeout(20000),...(options.signal?[options.signal]:[])])});entry={url,at,http_status:r.status,success:r.ok};requests.push(entry);
 if([429,503].includes(r.status)){const delay=retryAfterDelay(r.headers.get('retry-after'));if(delay!==null)retryAfterMs=Math.max(retryAfterMs??0,delay);}
 if(!r.ok){await r.body?.cancel().catch(()=>{});return r;}
 return await readBoundedResponse(r,maxResponseBytes);
 }catch(e){if(entry)Object.assign(entry,{success:false,error:e.name});else requests.push({url,at,http_status:null,success:false,error:e.name});throw e;}};
 try{const response=await request(adapter.url);if(!response.ok)return {error:[401,403,429].includes(response.status)?'verification':'network',message:'Official source HTTP '+response.status,plans:[],requests,retry_after_ms:retryAfterMs};
 const doc=new DOMParser().parseFromString(await response.text(),'text/html');let result;try{result=adapter.parse(doc);}catch{return {error:'structure',message:'Provider parser failed',plans:[],requests};}
 if(allowedUrls && target.id==='student-experience' && result.partial){
  return {error:'structure',message:'Minervahaven availability signals are incomplete or conflicting',plans:[],requests};
 }
 if(!result.error&&adapter.enrich)result=await adapter.enrich(doc,result,request);
 return boundedResult({...result,requests:[...requests,...(result.requests || []).filter(r=>r.error)],retry_after_ms:retryAfterMs});
 }catch(e){return {error:'network',message:e.name==='AbortError'?'Request cancelled':'Source request failed',plans:[],requests,retry_after_ms:retryAfterMs};}
 }
 let context,stage='network';const at=new Date().toISOString();
 try{browserTask ||= launcher.launch({headless:true}).catch(e=>{browserTask=null;throw e;});const browser=await browserTask;signal?.throwIfAborted();context=await browser.newContext();const cancel=()=>context.close().catch(()=>{});signal?.addEventListener('abort',cancel,{once:true});
 try{const page=await context.newPage();page.setDefaultTimeout(20000);const response=await page.goto(adapter.url,{waitUntil:'domcontentloaded',timeout:30000});
 if(response&&[401,403,429].includes(response.status()))return {error:'verification',message:'Official source HTTP '+response.status(),plans:[],http_status:response.status()};
 const selector=target.id.startsWith('xior-')?'#yardi-modal-form':target.id==='student-experience'?'#filterForm':target.id==='domain'?'[id^=FP_Detail_]':'#divFPRows > tr';
 await page.locator(selector).waitFor({state:'attached',timeout:15000}).catch(()=>{});
 for(const content of scripts)await page.addScriptTag({content});
 stage='parser';const result=await page.evaluate(async id=>{const a=globalThis.HousingProviders[id];if(a.prepare)await a.prepare(document);let r=a.parse(document);if(a.enrich)r=await a.enrich(document,r);return r;},target.id);
 return boundedResult({...result,requests:[{url:adapter.url,at,http_status:response?.status() ?? null,success:response?.ok() ?? null},...(result.requests || [])]});
 }finally{signal?.removeEventListener('abort',cancel);}
 }catch(e){return {error:stage==='parser'?'structure':'network',message:'Headless source check failed: '+e.name,plans:[]};}finally{await context?.close().catch(()=>{});}
 },async close(){if(browserTask)await (await browserTask).close();}};
 if(options===undefined)productionCollectors.set(collector,collector.check);
 return collector;
}
