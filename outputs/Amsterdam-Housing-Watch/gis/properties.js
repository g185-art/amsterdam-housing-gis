// Map reference only. All building geography is loaded from generated GeoJSON.
export const CENTRUM=Object.freeze({latitude:52.3731,longitude:4.8936,label:'Amsterdam Centrum · Dam 广场参考点'});
export const RADII_KM=Object.freeze([2,5,10]);
export function propertyFor(listing,properties=[]) {
 return properties.find(p=>p.provider===listing.provider&&
  (listing.building_id?p.id===listing.building_id:(p.monitor_building_name || p.name)===listing.building ||
   (p.id==='campus-diemen'&&['OurCampus Amsterdam Diemen','Campus Diemen Zuid'].includes(listing.building)))) || null;
}
