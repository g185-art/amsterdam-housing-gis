const uniqueIssues=(items,key,label)=>{
 const seen=new Set(),duplicates=new Set();
 for(const item of items){const id=item?.[key];if(id==null)continue;if(seen.has(id))duplicates.add(id);seen.add(id);}
 return [...duplicates].map(id=>`${label} ${id} appears more than once`);
};
export function inspectV0(data){
 const buildings=new Set(data.buildings.map(x=>x.building_id)),monitors=new Set(data.monitorStatus.map(x=>x.monitor_id)),issues=[];
 issues.push(...uniqueIssues(data.buildings,'building_id','Building ID'),...uniqueIssues(data.monitorStatus,'monitor_id','Monitor ID'),...uniqueIssues(data.roomTypes,'room_type_id','Room type ID'),...uniqueIssues(data.listings,'listing_id','Listing ID'),...uniqueIssues(data.history,'event_id','History event ID'));
 for(const row of [...data.roomTypes,...data.listings])if(!buildings.has(row.building_id))issues.push(`Unknown building reference ${row.building_id}`);
 for(const row of data.listings)if(row.monitor_id&&!monitors.has(row.monitor_id))issues.push(`Unknown monitor reference ${row.monitor_id}`);
 for(const row of data.history)if(row.monitor_id&&!monitors.has(row.monitor_id))issues.push(`Unknown monitor reference ${row.monitor_id}`);
 return [...new Set(issues)];
}
