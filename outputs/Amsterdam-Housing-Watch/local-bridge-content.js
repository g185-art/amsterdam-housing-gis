// Isolated extension content script. Never expose arbitrary runtime messages.
(() => {
 const allowedPage=location.origin==='http://127.0.0.1:8765'&&['/','/gis.html','/dashboard.html','/validation.html'].includes(location.pathname);
 if(!allowedPage||window.top!==window)return;
 const allowed=new Set(['start','stop','get-state','gis-data','resume','read-v0','validation-snapshot','validate-now']);
 window.addEventListener('message',async event=>{
  const m=event.data;if(event.source!==window||event.origin!==location.origin||m?.channel!=='housing-local-request'||typeof m.id!=='string'||!allowed.has(m.action))return;
  try{const result=await chrome.runtime.sendMessage({type:'local-monitor',action:m.action,site:m.site});window.postMessage({channel:'housing-local-response',id:m.id,result},location.origin);}
  catch{window.postMessage({channel:'housing-local-response',id:m.id,result:{error:'Extension connection lost. Reload this page after reloading the extension.'}},location.origin);}
 });
})();
