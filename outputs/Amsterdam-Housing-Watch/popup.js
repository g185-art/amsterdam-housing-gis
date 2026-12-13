import {t as websiteText} from './website/messages.js';
import {t,initI18n} from './i18n/index.js';
import {chooser} from './monitoring/chooser.js';
import {startMonitoring,stopMonitoring,getMonitoringStatus} from './monitoring/controller.js';
const $=id=>document.getElementById(id);
let busy=false,reading=false;
initI18n();
const selection=chooser($('choices'));
$('choices').onchange=()=>{if($('detail').textContent===t('chooseFirst'))$('detail').textContent='';};
const time=value=>value?new Date(value).toLocaleTimeString([], {hour12:false}):'—';
$('open-listings').textContent=websiteText('openLocalListings');
$('language').onchange=()=>{localStorage.setItem('housingLanguage',$('language').value);location.reload();};
async function refresh(){
 if(reading)return;
 reading=true;
 try{
  const s=await getMonitoringStatus();
  selection.update(s.targetIds,s.enabled,s.rows);
  $('status').textContent=t({running:'popupRunning',stopped:'stopped',starting:'popupStarting',error:'popupIssues'}[s.status]);
  $('status').dataset.state=s.status;
  $('detail').textContent=s.noticeError?t('alertProblem'):'';
  $('guide').textContent=t(s.enabled?'pauseToEdit':'popupGuide');
  $('last').textContent=t('lastCheck')+': '+time(s.lastCheck);
  $('next').textContent=t('nextCheckLabel')+': '+time(s.nextCheck);
  $('start').disabled=busy||s.enabled;
  $('stop').disabled=busy||!s.enabled;
 }catch(e){$('detail').textContent=e.message;$('start').disabled=true;$('stop').disabled=false;}
 finally{reading=false;}
}
async function command(fn){
 if(busy)return;
 busy=true;$('start').disabled=$('stop').disabled=true;
 let failure;
 try{await fn();}catch(e){failure=e.message;}
 finally{busy=false;await refresh();if(failure)$('detail').textContent=failure;}
}
$('start').onclick=()=>{
 const ids=selection.ids();
 if(!ids.length){$('detail').textContent=t('chooseFirst');return;}
 return command(()=>startMonitoring(ids));
};
$('stop').onclick=()=>command(stopMonitoring);
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes.housingWatchV1)refresh();});
const timer=setInterval(refresh,2000);addEventListener('pagehide',()=>clearInterval(timer));refresh();
