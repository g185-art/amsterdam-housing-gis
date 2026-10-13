export const localPage=()=>globalThis.location?.origin==='http://127.0.0.1:8765'&&['/','/gis.html','/dashboard.html','/validation.html'].includes(location.pathname);
export function localMonitor(action,site,timeoutMs=12000){
 if(!localPage())return Promise.reject(Error('Local extension connection is unavailable here.'));
 return new Promise((resolve,reject)=>{
 const id=crypto.randomUUID();let retry;
 const receive=event=>{if(event.source!==window||event.origin!==location.origin||event.data?.channel!=='housing-local-response'||event.data.id!==id)return;cleanup();const r=event.data.result;r?.error?reject(Error(r.error)):resolve(r);};
 const cleanup=()=>{clearTimeout(timeout);clearInterval(retry);window.removeEventListener('message',receive);};
 const timeout=setTimeout(()=>{cleanup();reject(Error('请在 Chrome 扩展管理页重新加载 Amsterdam Housing Monitor，然后刷新此页面。'));},timeoutMs);
 const send=()=>window.postMessage({channel:'housing-local-request',id,action,site},location.origin);
 window.addEventListener('message',receive);send();
 // Startup content scripts may attach after this module. Only retry read-only discovery.
 if(action==='get-state')retry=setInterval(send,500);
 });
}
let initialized=false;
export async function connectLocalMonitor(){
 await localMonitor('get-state');
 if(!initialized){await localMonitor('start');initialized=true;}
}
