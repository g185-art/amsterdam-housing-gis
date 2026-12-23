// Private, bounded scheduler for the zero-target acceptance.
export async function triggerNodeCheck(event, env, fetcher = fetch) {
 const scheduledAt = event.scheduledTime;
 const slot = Math.floor(scheduledAt / 60000) * 60000;
 const slots = JSON.parse(env.E2B_SLOTS);
 const index = slots.indexOf(slot);
 if (index < 0 || Date.now() >= slot + 120000) return;
 event.noRetry();
 const response = await fetcher('https://api.github.com/repos/g185-art/amsterdam-housing-gis/deployments', {
  method:'POST',
  redirect:'manual',
  headers:{
   Authorization:'Bearer '+env.GITHUB_DEPLOYMENTS_TOKEN,
   Accept:'application/vnd.github+json',
   'Content-Type':'application/json',
   'User-Agent':'AmsterdamHousing-E2B'
  },
  body:JSON.stringify({
   ref:env.E2B_SHA, task:'housing-e2b-zero-target', environment:'housing-e2b',
   auto_merge:false, required_contexts:[], transient_environment:true,
   production_environment:false, payload:{slot:index+1,scheduledAt:new Date(slot).toISOString()}
  }),
  signal:AbortSignal.timeout(10000)
 });
 if(response.status!==201) throw Error('GitHub deployment trigger HTTP '+response.status);
 const {id}=await response.json();
 if(!Number.isSafeInteger(id)) throw Error('Missing GitHub deployment receipt');
 const receipt={deployment_id:id, slot:index+1, scheduled_at:new Date(slot).toISOString()};
 console.log(JSON.stringify(receipt));
 await env.EVIDENCE.put('e2b-deployment-'+(index+1),JSON.stringify(receipt),{expirationTtl:3600});
}
export default {scheduled(event, env) { return triggerNodeCheck(event, env); }};
