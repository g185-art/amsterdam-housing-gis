// Single-process local outbox. Preserve SubscriptionStore proof and ownership checks.
import {DatabaseSync} from 'node:sqlite';
import {chmodSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {SubscriptionStore} from '../scripts/email-subscriptions.mjs';

export class SoloStore extends SubscriptionStore {
 constructor(path,options={}){
  super(path,{...options,privateAlpha:true});
  this.sql=new DatabaseSync(path);
  chmodSync(path,0o600);
  this.sql.exec(`PRAGMA busy_timeout=3000;
   PRAGMA synchronous=FULL;
   CREATE TABLE IF NOT EXISTS local_state(id INTEGER PRIMARY KEY CHECK(id=1),data TEXT NOT NULL);`);
  this.sql.prepare('INSERT OR IGNORE INTO local_state VALUES(1,?)').run(JSON.stringify({
   version:1,subscriptions:[],challenges:[],sessions:[],batches:{}
  }));
 }
 transact(fn){
  const task=this.queue.then(async()=>{
   this.sql.exec('BEGIN IMMEDIATE');
   try{
    const {data}=this.sql.prepare('SELECT data FROM local_state WHERE id=1').get();
    const state=JSON.parse(data);
    if(state.version!==1)throw Error('Unsupported local state');
    const result=structuredClone(await fn(state));
    const next=JSON.stringify(state);
    if(next!==data)this.sql.prepare('UPDATE local_state SET data=? WHERE id=1').run(next);
    this.sql.exec('COMMIT');
    return result;
   }catch(error){this.sql.exec('ROLLBACK');throw error;}
  });
  this.queue=task.catch(()=>{});
  return task;
 }
 async close(){await this.queue;this.sql.close();}
}

export function openSoloStore(dir){
 const legacy=join(dir,'state.json'),file=join(dir,'alpha.sqlite');
 if(existsSync(legacy)){
  if(existsSync(file))throw Error('Ambiguous private state: isolate each store in its own directory');
  return new SubscriptionStore(legacy,{privateAlpha:true});
 }
 return new SoloStore(file);
}
