export function diagnostics(result,at=Date.now()){
 result=result || {};
 const error=result?.error,plans=result?.plans || [],types=plans.filter(p=>p.entityType!=='unit'),units=plans.filter(p=>p.entityType==='unit');
 const status=error?(['network','request'].includes(error)?'monitor_network_error':error==='verification'?'monitor_unverified':'monitor_parse_error'):
 !plans.length?'monitor_parse_error':result.partial||plans.some(p=>p.status==='unknown')?'monitor_unverified':plans.some(p=>p.status==='available')?'monitor_ok_available':'monitor_ok_no_availability';
 const complete=!error&&!result.partial&&types.length>0&&types.every(p=>(result.complete_unit_types || []).includes(p.sourceId));
 return {status,last_sample_time:new Date(at).toISOString(),last_request_time:result.requests?.at(-1)?.at || null,request_success:error?false:result.requests?.length?result.requests.every(r=>r.success):null,http_status:result.http_status ?? null,
 http_status_note:'DOM samples do not expose document HTTP status; explicit fetch statuses appear in requests.',parser_result:error || (!plans.length?'empty_unverified':result.partial?'partial':'ok'),
 room_types_found:types.length,listings_found:units.length,available_room_types:error||result.partial||types.some(p=>p.status==='unknown')?null:types.filter(p=>p.status==='available').length,
 available_units:complete?units.filter(p=>p.status==='available').length:null,requests:result.requests || [],error:result.message || null};
}
