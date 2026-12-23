const enabled=document.querySelector('#enabled'), status=document.querySelector('#status');
async function refresh(){const s=await chrome.storage.local.get(['housingSnapshotEnabled','housingSnapshotStatus']);enabled.checked=s.housingSnapshotEnabled===true;status.textContent=JSON.stringify(s.housingSnapshotStatus||{status:'not exported'});}
enabled.addEventListener('change',async()=>{await chrome.storage.local.set({housingSnapshotEnabled:enabled.checked});if(enabled.checked)await chrome.alarms.create('housing-snapshot',{periodInMinutes:1});else await chrome.alarms.clear('housing-snapshot');await refresh();});
await refresh();
