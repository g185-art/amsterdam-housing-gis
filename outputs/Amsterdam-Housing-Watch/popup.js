import {t as websiteText} from './website/messages.js';
import {t,initI18n} from './i18n/index.js';
import {OPTIONS} from './config.js';
import {chooser} from './monitoring/chooser.js';
import {startMonitoring,stopMonitoring,getMonitoringStatus} from './monitoring/controller.js';
const $=id=>document.getElementById(id);
let busy=false,reading=false,pausedKey='';
initI18n();
if(globalThis.location?.search==='?welcome'){
 document.body.classList.add('welcome');
 document.querySelector('h1').textContent='Amsterdam Housing Intelligence';
 $('welcome-note').hidden=false;
}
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
  const rows=s.rows||[],paused=rows.filter(r=>r.paused);
  const ok=rows.filter(r=>r.status==='healthy').length;
  $('guide').textContent=s.enabled?t('runSummary',{ok,paused:paused.length,other:rows.length-ok-paused.length})+' · '+t('pauseToEdit'):t('firstStep');
  const key=s.enabled?paused.map(r=>r.id).join(','):'';
  if(key!==pausedKey){
   pausedKey=key;
   $('paused-actions').replaceChildren();
   if(s.enabled)for(const row of paused){
    const target=OPTIONS[row.id],box=document.createElement('div');
    const link=document.createElement('a'),retry=document.createElement('button');
    link.href=target.url;link.target='_blank';link.rel='noopener';link.textContent=target.name+' · '+t('siteLink');
    if(target.manualResult&&row.errorType==='verification'){
     link.onclick=event=>{
      event.preventDefault();
      return command(()=>chrome.runtime.sendMessage({type:'open-site',site:row.id,monitor:true}));
     };
    }
    retry.textContent=t('checkAgain');
    retry.onclick=()=>command(async()=>{
     const result=await chrome.runtime.sendMessage({type:'resume',site:row.id});
     if(result?.error)throw Error(result.error);
    });
    box.append(link,retry);$('paused-actions').append(box);
   }
  }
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

async function setupWebsite(){
 const toggle=$('site-share'),back=$('site-return');
 if(!toggle)return;
 $('site-label').textContent=websiteText('watchConnect');
 $('site-privacy').textContent=websiteText('watchPrivacy');
 back.textContent=websiteText('watchReturn')+' ↗';
 const tabs=await chrome.tabs.query({url:'http://127.0.0.1/*'}).catch(()=>[]);
 if(tabs.some(tab=>tab.url?.startsWith('http://127.0.0.1:4187/')))back.href='http://127.0.0.1:4187/';
 else{back.href='index.html';back.textContent=websiteText('openLocalListings')+' ↗';}
 toggle.checked=(await chrome.storage.local.get('showOnAHI')).showOnAHI===true;
 back.hidden=!toggle.checked;
 toggle.disabled=false;
 toggle.onchange=async()=>{
  toggle.disabled=true;
  try{await chrome.storage.local.set({showOnAHI:toggle.checked});}
  catch{toggle.checked=!toggle.checked;}
  finally{toggle.disabled=false;back.hidden=!toggle.checked;}
 };
}
void setupWebsite().catch(()=>{$('site-privacy').textContent=websiteText('localError');});
