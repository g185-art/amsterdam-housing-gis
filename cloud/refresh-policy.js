// Original bounded acquisition policy; no cached inventory is promoted to fresh evidence.
export const DEFAULT_RESPONSE_BYTES=1024*1024;
export function retryAfterDelay(value,now=Date.now()){
 if(typeof value!=='string'||!value.trim())return null;
 const text=value.trim();
 if(/^\d+$/.test(text)){
  const ms=Number(text)*1000;
  return Number.isSafeInteger(ms)&&ms>=0&&now+ms<=8640000000000000?ms:null;
 }
 // HTTP-date only: Date.parse accepts ambiguous numbers and local-date strings.
 if(!/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(text))return null;
 const at=Date.parse(text);return Number.isFinite(at)?Math.max(0,at-now):null;
}
export function refreshDelay({interval,status,previousStatuses=[],retryAfterMs=null}){
 if(status.startsWith('healthy_'))return interval;
 let streak=0;
 for(const prior of previousStatuses){if(prior.startsWith('healthy_'))break;streak++;}
 const backoff=Math.min(10800000,interval*3*2**Math.min(streak,8));
 return Math.max(interval,backoff,Number.isSafeInteger(retryAfterMs)&&retryAfterMs>=0?retryAfterMs:0);
}
export async function readBoundedResponse(response,limit=DEFAULT_RESPONSE_BYTES){
 if(!Number.isSafeInteger(limit)||limit<1||limit>16*1024*1024)throw Error('Invalid response byte limit');
 const declared=response.headers.get('content-length');
 if(declared!==null&&/^\d+$/.test(declared)&&Number(declared)>limit){await response.body?.cancel().catch(()=>{});throw Error('Source response byte limit exceeded');}
 const reader=response.body?.getReader();const chunks=[];let bytes=0;
 if(reader)try{
  while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;
   if(bytes>limit){await reader.cancel().catch(()=>{});throw Error('Source response byte limit exceeded');}chunks.push(value);
  }
 }finally{reader.releaseLock();}
 const headers=new Headers(response.headers);headers.delete('content-encoding');headers.delete('content-length');
 return new Response([204,205,304].includes(response.status)?null:Buffer.concat(chunks),{status:response.status,statusText:response.statusText,headers});
}
