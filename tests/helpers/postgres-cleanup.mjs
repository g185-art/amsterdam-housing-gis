// pg-pool may resolve end() after scheduling client close, before sockets emit end.
// Track public events before connecting so the disposable server never kills live clients.
const pendingEnds=new WeakMap();
export function trackTestPool(pool){
 const pending=new Set();pendingEnds.set(pool,pending);
 pool.on('connect',client=>{
  const ended=new Promise(resolve=>client.once('end',resolve));pending.add(ended);
  ended.then(()=>pending.delete(ended));
 });
 return pool;
}
export async function endTestPool(pool){
 if(!pool)return;
 const pending=pendingEnds.get(pool);if(!pending)throw Error('Disposable test pool must be tracked before connecting');
 await pool.end();
 await Promise.all([...pending]);
}
