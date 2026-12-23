// Private simulation only. Count every attempt, including uncertain results.
export function reservePreview(db,now,kind){
 const iso=new Date(now).toISOString(), day=iso.slice(0,10),month=iso.slice(0,7);
 const b=db.previewBudget??={day,month,daily:0,monthly:0,blocked:0};
 if(!['verification','alert'].includes(kind)||day<b.day||
    ![b.daily,b.monthly,b.blocked].every(n=>Number.isSafeInteger(n)&&n>=0))
  throw Error('Invalid preview budget or clock rollback');
 if(b.month!==month){b.month=month;b.monthly=0;}
 if(b.day!==day){b.day=day;b.daily=0;}
 // Leave ten daily slots for verification and margin below provider limits.
 if(b.daily>=(kind==='alert'?70:80)||b.monthly>=2400){b.blocked++;return false;}
 b.daily++;b.monthly++;return true;
}
