import {localPage,localMonitor} from '../local-bridge.js';
/** Public Wang-facing boundary. No provider imports and no monitoring startup.
 * Reject on disconnected/unsupported source; never substitute fake empty history. */
export async function readV0(){
 let result;
 if(globalThis.location?.protocol==='chrome-extension:'&&globalThis.chrome?.runtime?.sendMessage){
  result=await chrome.runtime.sendMessage({type:'housing-data-v0'});
 }else if(localPage()){
  result=await localMonitor('read-v0');
 }else throw Error('V0 requires the installed extension or its trusted localhost page');
 if(result?.error)throw Error(result.error);
 if(result?.contractVersion!=='0'||!['buildings','monitorStatus','roomTypes','listings','history'].every(k=>Array.isArray(result[k])))throw Error('Invalid V0 response');
 return result;
}
export async function readValidationSnapshot(){
 let result;
 if(globalThis.location?.protocol==='chrome-extension:'&&globalThis.chrome?.runtime?.sendMessage){
  result=await chrome.runtime.sendMessage({type:'validation-snapshot'});
 }else if(localPage()){
  result=await localMonitor('validation-snapshot');
 }else throw Error('Live validation requires the installed extension or its trusted localhost page');
 if(result?.error)throw Error(result.error);
 if(!Array.isArray(result?.targets)||!result?.sites)throw Error('Invalid live validation snapshot');
 return result;
}
export async function runValidationNow(){
 let result;
 if(globalThis.location?.protocol==='chrome-extension:'&&globalThis.chrome?.runtime?.sendMessage){
  result=await chrome.runtime.sendMessage({type:'validate-now'});
 }else if(localPage()){
  result=await localMonitor('validate-now',undefined,180000);
 }else throw Error('Live validation requires the installed extension or its trusted localhost page');
 if(result?.error)throw Error(result.error);
 return result;
}
