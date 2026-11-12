import {validateSnapshot} from '../outputs/Amsterdam-Housing-Watch/model/website-client.js';

export function snapshotPublisher(env, fetcher = fetch) {
 const {CF_ACCOUNT_ID:account, CF_KV_NAMESPACE_ID:namespace, CF_KV_WRITE_TOKEN:token} = env;
 if (!account && !namespace && !token) return null;
 if (![account, namespace].every(id => /^[a-f0-9]{32}$/i.test(id ?? '')) || !token) {
  throw Error('Incomplete snapshot publisher configuration');
 }
 const url = `https://api.cloudflare.com/client/v4/accounts/${account}/storage/kv/namespaces/${namespace}/values/v0?expiration_ttl=86400`;
 return async (snapshot, signal) => {
  const body = JSON.stringify(validateSnapshot(snapshot));
  if (Buffer.byteLength(body) > 1024 * 1024) throw Error('Snapshot exceeds 1 MiB');
  const response = await fetcher(url, {
   method:'PUT', redirect:'error', headers:{Authorization:`Bearer ${token}`, 'Content-Type':'application/json'},
   body, signal:AbortSignal.any([signal, AbortSignal.timeout(10000)])
  });
  if (!response.ok || !(await response.json()).success) throw Error('Snapshot publication failed');
 };
}
