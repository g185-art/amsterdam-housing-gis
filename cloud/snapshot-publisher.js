import {validateSnapshot} from '../outputs/Amsterdam-Housing-Watch/model/website-client.js';

const writeVariables = ['CF_ACCOUNT_ID','CF_KV_NAMESPACE_ID','CF_KV_WRITE_TOKEN'];
export const hasSnapshotWriteConfig = env => writeVariables.some(key => env[key] !== undefined);

export function snapshotPublisher(env, fetcher = fetch, policy) {
 const {CF_ACCOUNT_ID:account, CF_KV_NAMESPACE_ID:namespace, CF_KV_WRITE_TOKEN:token} = env;
 if (!hasSnapshotWriteConfig(env)) return null;
 if (![account, namespace].every(id => /^[a-f0-9]{32}$/i.test(id ?? '')) || typeof token !== 'string' || !token.trim()) {
  throw Error('Incomplete snapshot publisher configuration');
 }
 if (!policy || !['zero-target-test','production'].includes(policy.mode)) {
  throw Error('Snapshot publication policy is required');
 }
 const url = `https://api.cloudflare.com/client/v4/accounts/${account}/storage/kv/namespaces/${namespace}/values/v0?expiration_ttl=86400`;
 return async (snapshot, signal) => {
  validateSnapshot(snapshot);
  if (policy.mode === 'zero-target-test' && (
   !snapshot.monitorStatus.length ||
   snapshot.monitorStatus.some(m=>m.status!=='OFFLINE'||m.last_checked!==null||m.last_success!==null) ||
   snapshot.roomTypes.length || snapshot.listings.length || snapshot.history.length
  )) throw Error('Zero-target publication requires a pristine offline snapshot');
  if (policy.mode === 'production') {
   if (!(Date.now() < policy.publicationExpires)) throw Error('Publication approval expired before writing snapshot');
   if ([...snapshot.listings,...snapshot.history].some(row=>!policy.approvedTargets.includes(row.monitor_id)) ||
       snapshot.roomTypes.some(row=>!policy.approvedBuildings.includes(row.building_id)) ||
       snapshot.monitorStatus.some(m=>!policy.approvedTargets.includes(m.monitor_id) &&
        (m.status!=='OFFLINE'||m.last_checked!==null||m.last_success!==null))) {
    throw Error('Snapshot contains observations outside the approved publication scope');
   }
  }
  const body = JSON.stringify(snapshot);
  if (Buffer.byteLength(body) > 1024 * 1024) throw Error('Snapshot exceeds 1 MiB');
  const response = await fetcher(url, {
   method:'PUT', redirect:'error', headers:{Authorization:`Bearer ${token}`, 'Content-Type':'application/json'},
   body, signal:AbortSignal.any([signal, AbortSignal.timeout(10000)])
  });
  if (!response.ok || !(await response.json()).success) throw Error('Snapshot publication failed');
 };
}
