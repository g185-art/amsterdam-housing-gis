export const marketFields=['availability_status','rent','rent_min','rent_max','rent_raw','service_cost','available_date','surface_area','address','latitude','longitude','provider_listing_id','booking_url','size_m2','capacity','furnished'];
// Local extension only. Amsterdam calendar boundaries include 23/25 hour days.
const calendar=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'});
export const dayOf=at=>calendar.format(new Date(at));
export function nextMidnight(now){
  const day=dayOf(now);
  let low=now, high=now+27*3600000;
  while(high-low>1){
    const mid=Math.floor((low+high)/2);
    if(dayOf(mid)===day)low=mid;else high=mid;
  }
  return high;
}

// Keep one comparison state per identity outside the visible observations.
// Never turn the rollover time into a new sample.
export function retainDay(history,day){
  if(history.retentionDay>=day)return history;
  const keep=at=>at && dayOf(at)>=day;
  const trim=rows=>rows.filter(r=>keep(r.last_at)).map(r=>keep(r.first_at)?r:
    {...r,first_at:r.last_at,samples:1});
  const coverage=trim(history.coverage);
  const next={...history,retentionDay:day,coverage,listings:{},baseline:{...history.baseline},
    events:history.events.filter(e=>keep(e.observed_at)),
    lastSampleBeforeDay:history.last_observed_at || history.lastSampleBeforeDay || null,
    started_at:coverage[0]?.first_at??null,
    last_observed_at:keep(history.last_observed_at)?history.last_observed_at:null};
  for(const [id,r] of Object.entries(history.listings)){
    const current=keep(r.listing.last_seen);
    const record={...r,versions:current?trim(r.versions):[],
      episodes:r.episodes.filter(e=>!e.closed_at || (current && keep(e.closed_at)))};
    if(current)next.listings[id]=record;
    else {
      // A floorplan only needs comparison fields. Units can also be used
      // by the reducer to build an explicit complete-inventory absence.
      const fields=['listing_id','provider','monitor_id','room_type_id','entity_type',
        ...marketFields,'first_seen','last_seen','last_changed_at'];
      if(record.listing.entity_type==='floorplan')
        record.listing=Object.fromEntries(fields.map(k=>[k,record.listing[k]]));
      next.baseline[id]=record;
    }
  }
  return next;
}

export const DAILY='housing-history-midnight';
export function dailyMaintenance(providers){
  let completed;
  return async function maintain(){
    const now=Date.now(), day=dayOf(now);
    if(completed===day)return;
    const area=chrome.storage.local;
    try{
      const when=nextMidnight(now);
      const alarm=await chrome.alarms.get(DAILY);
      if(alarm?.scheduledTime!==when)await chrome.alarms.create(DAILY,{when});
      const marker='housingHistoryCleanDay';
      if((await area.get(marker))[marker]!==day){
        // Serialized with all reports. Retry incomplete sweeps after interruption.
        let incomplete=false;
        for(const provider of providers){
          try{
            const key='housingHistoryV1:'+provider;
            const h=(await area.get(key))[key];
            if(!h)continue;
            if(h.schema_version!==1 || h.provider!==provider)throw Error('Unexpected history schema');
            const next=retainDay(h,day);
            if(next!==h)await area.set({[key]:next});
          }catch{
            incomplete=true;
            console.warn("History cleanup deferred for",provider);
          }
        }
        const {housingWatchV1:watch}=await area.get('housingWatchV1');
        if(watch?.events){
          const events=watch.events.filter(e=>dayOf(e.at)>=day);
          if(events.length!==watch.events.length)await area.set({housingWatchV1:{...watch,events}});
        }
        if(incomplete)throw Error("Incomplete history cleanup");
        await area.set({[marker]:day});
      }
      completed=day;
    }catch{
      console.warn('Daily history cleanup incomplete; retrying on next wake');
      try{await chrome.alarms.create(DAILY,{delayInMinutes:5});}catch{}
    }
  };
}
