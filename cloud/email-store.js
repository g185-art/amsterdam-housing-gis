import {SubscriptionStore} from '../scripts/email-subscriptions.mjs';
// Preserve existing proof/ownership behavior. One private row serializes MVP preference writes.
export class PostgresSubscriptionStore extends SubscriptionStore {
 constructor(pool,options={}){super(null,options);this.pool=pool;}
 async transact(fn){
  const client=await this.pool.connect();
  try{await client.query('BEGIN');const {rows:[row]}=await client.query('SELECT data FROM email_subscription_state WHERE id=1 FOR UPDATE');
   if(!row||row.data.version!==1)throw Error('Email migration required');
   const result=await fn(row.data);await client.query('UPDATE email_subscription_state SET data=$1 WHERE id=1',[row.data]);await client.query('COMMIT');return structuredClone(result);
  }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
 }
 async prune(){const result=await this.transact(db=>{
  const now=this.now();db.sessions=db.sessions.filter(s=>s.expires>now);db.challenges=db.challenges.filter(c=>c.expires>now);
  db.verificationRequests=(db.verificationRequests||[]).filter(r=>now-r.created<3600000);
  // Retain opaque tombstone identity/order, remove email after 30 days. Receipts contain no email.
  for(const s of db.subscriptions)if(s.unsubscribed_at&&now-Date.parse(s.unsubscribed_at)>30*86400000)s.email=null;
  return {ok:true};
 });
 await this.pool.query("DELETE FROM email_outbox WHERE created_at<now()-interval '30 days' AND status NOT IN ('sending')");
 await this.pool.query("DELETE FROM email_budgets WHERE bucket<to_char(now()-interval '13 months','YYYY-MM')");
 return result;}
}

// Injected scheduling is only for deterministic offline lifecycle tests; runtime uses one-hour intervals.
export async function startEmailMaintenance(store,{setIntervalFn=setInterval,clearIntervalFn=clearInterval,onError=()=>console.error(JSON.stringify({operation:'email-maintenance',status:'failed'}))}={}){
 let stopped=false,pending=Promise.resolve();
 const run=()=>{if(stopped)return pending;pending=pending.then(()=>store.prune()).catch(()=>{onError();});return pending;};
 await run();const timer=setIntervalFn(run,3600000);timer.unref?.();
 return async()=>{stopped=true;clearIntervalFn(timer);await pending;};
}
