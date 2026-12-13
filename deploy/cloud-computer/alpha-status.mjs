import {DatabaseSync} from 'node:sqlite';
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
const dir=process.env.AHI_ALPHA_STATE;
if(!dir)throw Error('Private Alpha is not configured');
const path=join(dir,'alpha.sqlite');
let state;
if(existsSync(path)){
 const sql=new DatabaseSync(path,{readOnly:true});
 try{state=JSON.parse(sql.prepare('SELECT data FROM local_state WHERE id=1').get().data);}
 finally{sql.close();}
}else state=JSON.parse(readFileSync(join(dir,'state.json'),'utf8'));
const now=Date.now();
const sources=Object.entries(state.ourDomain||{}).map(([target,r])=>({
 target,status:r.expires<now?'stale':r.status,observedChecks:r.checks,validChecks:r.valid,
 maxGapSeconds:r.maxGapMs/1000,lastValid:r.lastValid?new Date(r.lastValid).toISOString():null
}));
console.log(JSON.stringify({mode:'simulation',previewBudget:state.previewBudget,sources,queued:state.alerts?.jobs.length||0,
 uncertain:(state.alerts?.receipts||[]).filter(r=>r.status==='uncertain').length},null,2));
if(sources.length!==2||sources.some(s=>s.status!=='ok'))process.exitCode=1;
