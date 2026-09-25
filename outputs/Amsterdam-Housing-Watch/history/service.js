import {getProvider} from '../providers/index.js';
import {HistoryRepository} from './repository.js';
let repository;
const repo=()=>repository ||= new HistoryRepository(chrome.storage.local);
// Historical writes are deliberately isolated from legacy alert delivery.
export async function recordReport(provider, result, at, interval, gap=false) {
  const adapter=getProvider(provider);
  const listings=[];
  if(!result.error) for(const plan of result.plans) listings.push(adapter.normalize(plan,at));
  return repo().record({provider,track_catalog:true,observed_at:new Date(at).toISOString(),listings,
    error:result.error || null,complete_unit_types:result.complete_unit_types || [],gap,max_gap_ms:Math.max(180000,interval*2500)});
}
export async function readHistory(provider) {getProvider(provider);return repo().read(provider);}
