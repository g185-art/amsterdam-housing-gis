import {t} from './website/messages.js';
import {startMonitoring,stopMonitoring,getMonitoringStatus} from './monitoring/controller.js';
const $=id=>document.getElementById(id);let busy=false,reading=false;
$('open-listings').textContent=t('openLocalListings');
const time=value=>value?new Date(value).toLocaleTimeString([], {hour12:false}):'—';
async function refresh(){if(reading)return;reading=true;try{const s=await getMonitoringStatus();
 $('status').textContent={running:'● Running',stopped:'○ Stopped',starting:'● Starting — awaiting checks',error:'Monitoring error'}[s.status];$('status').dataset.state=s.status;
 $('detail').textContent=s.errors.map(e=>e.target+': '+e.kind).join(' · ');
 $('last').textContent='Last check: '+time(s.lastCheck);$('next').textContent='Next check: '+time(s.nextCheck);
 $('start').disabled=busy||s.enabled;$('stop').disabled=busy||!s.enabled;
 }catch(e){$('status').textContent='Monitoring error';$('status').dataset.state='error';$('detail').textContent=e.message;$('start').disabled=true;$('stop').disabled=false;}finally{reading=false;}}
async function command(fn){busy=true;$('start').disabled=$('stop').disabled=true;try{await fn();}catch(e){$('detail').textContent=e.message;}finally{busy=false;await refresh();}}
$('start').onclick=()=>command(startMonitoring);$('stop').onclick=()=>command(stopMonitoring);
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes.housingWatchV1)refresh();});
const timer=setInterval(refresh,2000);addEventListener('pagehide',()=>clearInterval(timer));refresh();
