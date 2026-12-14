// Extension-initiated, read-only. No listener for commands from the web page.
(()=>{
 if(top!==window||!['http://127.0.0.1:4187','https://amsterdam-housing-intelligence.housing-watch.workers.dev'].includes(location.origin)||
    !['/','/index.html'].includes(location.pathname))return;
 let busy=false;
 async function send(){
  if(busy||document.hidden)return;
  busy=true;
  try{
   if(!chrome.runtime?.id)return;
   const result=await chrome.runtime.sendMessage({type:'website-status'});
   if(result?.linked!==undefined)window.postMessage({channel:'ahi-site-status-1',...result},location.origin);
  }catch{}finally{busy=false;}
 }
 chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='local'&&(changes.housingWatchV1||changes.showOnAHI))void send();
 });
 document.addEventListener('visibilitychange',send);
 setInterval(send,5000);
 void send();
})();
