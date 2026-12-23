(() => {
  "use strict";
  const adapter = globalThis.CanvasWatch?.matches(location.href)?globalThis.CanvasWatch:Object.values({...HousingProviders,...globalThis.PageWatches}).find(p => p.matches(location.href));
  if (!adapter) return;
  const site = adapter.id;
  let timer,authorized=false,sampleTask=null,cached=null,cacheKey=null,cacheAt=0;
  // Do not re-date a stale page on resume. Only the user's availability
  // check in this tab starts a short window to read the displayed result.
  let checkedManuallyAt=0,manualSelection=null;
  if(adapter.manualResult)document.addEventListener('click',event=>{
    const button=event.target?.closest?.('#yardi-modal-form button.js-yardi-next[data-current-step="1"]');
    if(event.isTrusted&&button?.type==='button'&&!button.disabled){
      manualSelection=adapter.manualSelection(document);
      checkedManuallyAt=Date.now();
    }
  },true);
  async function sample(){
    if(adapter.pageOnly)return adapter.parse(document);
    const raw=HousingParser.parse(document,site);
    if(!authorized||!adapter.enrich)return {...raw,sourceEvidence:HousingSourceEvidence.inspect(document,site,raw)};
    const key=JSON.stringify(raw);
    if(cached&&cacheKey===key&&Date.now()-cacheAt<15000)return cached;
    if(sampleTask)return sampleTask;
    sampleTask=adapter.enrich(document,raw).then(result=>{
      // Applies to explicit samples, mutation reports and timers alike.
      if(result.requests?.some(r=>[401,403,429].includes(r.http_status))){
        authorized=false;
        // Even when the watchdog has stopped waiting for its sample, a late
        // denial must pause this tab. The background ignores duplicate reports.
        void chrome.runtime.sendMessage({type:"report",site,result}).catch(()=>{});
        return result;
      }
      result.sourceEvidence=HousingSourceEvidence.inspect(document,site,result);
      cached=result;cacheAt=Date.now();cacheKey=key;
      return result;
    }).finally(()=>{sampleTask=null;});
    return sampleTask;
  }
  const openedAt=Date.now();
  async function report() {
    if(!authorized||Date.now()-openedAt>60000)return;
    try {
      const result=await sample();
      // Xior's initial DOM is a template until the official query returns.
      if(adapter.prepare && !result.error && result.plans.every(p=>p.status==='unknown') && Date.now()-openedAt<20000)return;
      await chrome.runtime.sendMessage({type:"report",site,result});
    }
    catch { /* Extension disabled/reloaded; background watchdog owns health. */ }
  }
  // Wait briefly for RentCafe's initial rendering, then observe its list updates.
  // Background messages also sample the DOM before reloading a dedicated tab.
  setTimeout(async () => {
    try{const permission=await chrome.runtime.sendMessage({type:'monitor-ready',site});authorized=permission?.authorized===true;if(authorized&&adapter.prepare)await adapter.prepare(document);}catch{}
    if(authorized)await report();
  }, 1800);
  const observer = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(report, 700);
  });
  observer.observe(document.getElementById("floorPlanDataContainer") || document.body, {childList:true, subtree:true, characterData:true,attributes:true,attributeFilter:["disabled","style"]});
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if(message?.type==='read-manual-result'&&adapter.manualResult){
      const age=Date.now()-checkedManuallyAt;
      if(!authorized||!checkedManuallyAt||!adapter.matches(location.href)||age<0||age>120000){
        respond({error:'verification',plans:[]});return false;
      }
      const result=adapter.manualResult(document,manualSelection);
      if(!result.error)checkedManuallyAt=0;
      respond(result);return false;
    }
    if (message?.type === "sample") {
      if(!authorized||Date.now()-openedAt>60000){
        respond({error:'network',message:'Waiting for a fresh authorized page',plans:[]});return false;
      }
      sample().then(respond,()=>respond({error:"network",message:"Sampling failed",plans:[]}));return true;
    }
  });
  setTimeout(report, 10000);
  if(adapter.prepare)setTimeout(report,21000);
  // Optional focus for a NEW application tab opened after a real availability
  // event. This never runs on arbitrary tabs or clicks an application button.
  setTimeout(async () => {
    try {
      const task=await chrome.runtime.sendMessage({type:'booking-ready',site});
      if(!task?.plan)return;
      adapter.focus(document, task.plan);
    }catch{}
  },2200);
})();
