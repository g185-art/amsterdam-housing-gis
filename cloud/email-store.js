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
 await this.pool.query("DELETE FROM email_api_limits WHERE bucket<now()-interval '1 hour'");
 return result;}
}

// Injected scheduling is only for deterministic offline lifecycle tests; runtime uses one-hour intervals.
export async function startEmailMaintenance(store,{setIntervalFn=setInterval,clearIntervalFn=clearInterval,onError=()=>console.error(JSON.stringify({operation:'email-maintenance',status:'failed'}))}={}){
 let stopped=false,pending=Promise.resolve();
 const run=()=>{if(stopped)return pending;pending=pending.then(()=>store.prune()).catch(()=>{onError();});return pending;};
 await run();const timer=setIntervalFn(run,3600000);timer.unref?.();
 return async()=>{stopped=true;clearIntervalFn(timer);await pending;};
}

// Persistent minute buckets use only keyed network identifiers, never raw IPs.
export function apiRateLimiter(pool,secret,{perClient=30,global=600,now=Date.now}={}){
 if(typeof secret!=='string'||secret.length<32)throw Error('API rate key must be at least 32 characters');
 if(![perClient,global].every(v=>Number.isInteger(v)&&v>0))throw Error('Invalid API rate limits');
 return async address=>{
  const {createHmac}=await import('node:crypto');const fingerprint=createHmac('sha256',secret).update(String(address)).digest('hex');
  const bucket=new Date(Math.floor(now()/60000)*60000),client=await pool.connect();
  try{await client.query('BEGIN');
   const subjects=[['global',global],['client:'+fingerprint,perClient]];
   for(const [subject] of subjects)await client.query('INSERT INTO email_api_limits(bucket,subject,used) VALUES($1,$2,0) ON CONFLICT DO NOTHING',[bucket,subject]);
   for(const [subject,limit] of subjects){const {rows:[row]}=await client.query('SELECT used FROM email_api_limits WHERE bucket=$1 AND subject=$2 FOR UPDATE',[bucket,subject]);if(row.used>=limit){await client.query('ROLLBACK');return false;}}
   for(const [subject] of subjects)await client.query('UPDATE email_api_limits SET used=used+1 WHERE bucket=$1 AND subject=$2',[bucket,subject]);
   await client.query('COMMIT');return true;
  }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
 };
}
PostgresSubscriptionStore.prototype.deliverySummary=async function(session){
 const ids=await this.transact(db=>{const email=this.owner(db,session);return db.subscriptions.filter(s=>s.email===email).map(s=>s.subscription_id);});
 return (await this.pool.query('SELECT status,count(*)::integer AS count FROM email_outbox WHERE subscription_id=ANY($1::text[]) GROUP BY status ORDER BY status',[ids])).rows;
};
