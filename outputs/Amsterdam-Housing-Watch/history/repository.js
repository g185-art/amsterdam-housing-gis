import {emptyHistory,reduceObservation} from './reducer.js';
export const HISTORY_PREFIX='housingHistoryV1:';
export const DEFAULT_MAX_BYTES=2_000_000; // Per provider; never silently truncate historical data.
/** Adapter over Chrome local storage; one atomic value per provider. The injected
 * area is also used in tests. No tenant profiles, credentials or HTML are stored. */
export class HistoryRepository {
  constructor(area, {maxBytes=DEFAULT_MAX_BYTES}={}) {this.area=area;this.maxBytes=maxBytes;this.queues=new Map();this.writeQueue=Promise.resolve();}
  async read(provider) {
    const key=HISTORY_PREFIX+provider;
    const value=(await this.area.get(key))[key] || emptyHistory(provider);
    if(value.schema_version!==1 || value.provider!==provider) throw new Error('Unsupported history schema; export before migrating');
    return value;
  }
  record(observation) {
    const provider=observation.provider;
    // Serialize all providers: history and the shared outbox must advance together.
    const pending=this.writeQueue.then(async()=>{
      const previous=await this.read(provider), result=reduceObservation(previous,observation);
      if(result.state===previous) return result;
      const key=HISTORY_PREFIX+provider;
      if(new TextEncoder().encode(JSON.stringify({[key]:result.state})).length>this.maxBytes) throw new Error('历史存储达到阶段一容量上限；请导出并迁移存储。现有记录保留，监测继续。');
      const syncKey='housingSyncQueueV1';
      const sync=(await this.area.get(syncKey))[syncKey];
      if(sync?.enabled===true){
        if(typeof sync.instanceId!=='string'||!sync.instanceId||!Number.isSafeInteger(sync.nextSequence)||sync.nextSequence<1||!Array.isArray(sync.records)) throw new Error('Invalid synchronization queue configuration');
        const record={version:1,instanceId:sync.instanceId,sequence:sync.nextSequence,id:sync.instanceId+':'+sync.nextSequence,observation:structuredClone(observation)};
        const next={...sync,nextSequence:sync.nextSequence+1,records:[...sync.records,record]};
        if(new TextEncoder().encode(JSON.stringify(next)).length>DEFAULT_MAX_BYTES) throw new Error('Synchronization queue is full; unconfirmed observations were retained');
        // Write both keys in one storage operation; crash atomicity still requires browser validation.
        await this.area.set({[key]:result.state,[syncKey]:next});
      } else await this.area.set({[key]:result.state});
      return result;
    });
    this.writeQueue=pending.catch(()=>{});
    this.queues.set(provider,this.writeQueue);
    return pending;
  }
}
