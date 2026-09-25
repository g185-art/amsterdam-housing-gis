import {emptyHistory,reduceObservation} from './reducer.js';
export const HISTORY_PREFIX='housingHistoryV1:';
export const DEFAULT_MAX_BYTES=2_000_000; // Per provider; never silently truncate historical data.
/** Adapter over Chrome local storage; one atomic value per provider. The injected
 * area is also used in tests. No tenant profiles, credentials or HTML are stored. */
export class HistoryRepository {
  constructor(area, {maxBytes=DEFAULT_MAX_BYTES}={}) {this.area=area;this.maxBytes=maxBytes;this.queues=new Map();}
  async read(provider) {
    const key=HISTORY_PREFIX+provider;
    const value=(await this.area.get(key))[key] || emptyHistory(provider);
    if(value.schema_version!==1 || value.provider!==provider) throw new Error('Unsupported history schema; export before migrating');
    return value;
  }
  record(observation) {
    const provider=observation.provider;
    const pending=(this.queues.get(provider) || Promise.resolve()).then(async()=>{
      const previous=await this.read(provider), result=reduceObservation(previous,observation);
      if(result.state===previous) return result;
      const key=HISTORY_PREFIX+provider;
      if(new TextEncoder().encode(JSON.stringify({[key]:result.state})).length>this.maxBytes) throw new Error('历史存储达到阶段一容量上限；请导出并迁移存储。现有记录保留，监测继续。');
      await this.area.set({[key]:result.state});
      return result;
    });
    this.queues.set(provider,pending.catch(()=>{}));
    return pending;
  }
}
