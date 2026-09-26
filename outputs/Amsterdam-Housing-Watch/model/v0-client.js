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
