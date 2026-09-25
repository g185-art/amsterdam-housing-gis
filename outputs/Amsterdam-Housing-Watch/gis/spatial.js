// Spherical great-circle distance, mean Earth radius (metres). No degree-box shortcut.
export const EARTH_RADIUS_M=6371008.8;
export function validPoint(point) {
  return !!point && Number.isFinite(point.latitude) && Number.isFinite(point.longitude)
    && Math.abs(point.latitude)<=90 && Math.abs(point.longitude)<=180;
}
export function distanceMeters(a,b) {
  if(!validPoint(a) || !validPoint(b))return null;
  const rad=x=>x*Math.PI/180;
  const lat1=rad(a.latitude),lat2=rad(b.latitude),dlat=lat2-lat1,dlon=rad(b.longitude-a.longitude);
  const h=Math.sin(dlat/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin(dlon/2)**2;
  return 2*EARTH_RADIUS_M*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))));
}
export function insideRadius(point,center,radiusKm) {
  if(!Number.isFinite(radiusKm)||radiusKm<=0)throw Error('半径须为正数');
  const metres=distanceMeters(point,center);
  return metres!==null && metres<=radiusKm*1000+1e-6;
}
export function pricePerSquareMetre(listing) {
  return Number.isFinite(listing.rent) && listing.rent>=0 && Number.isFinite(listing.surface_area) && listing.surface_area>0
    ? listing.rent/listing.surface_area : null;
}
export function pointGeometry(point) {return validPoint(point)?{type:'Point',coordinates:[point.longitude,point.latitude]}:null;}
