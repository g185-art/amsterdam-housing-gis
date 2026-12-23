import {t} from './messages.js';
export function createAtlasMap(element,onSelect){
 const L=globalThis.L;if(!L)return null;
 const map=L.map(element,{scrollWheelZoom:false,zoomAnimation:false,fadeAnimation:false,markerZoomAnimation:false});
 L.control.scale({imperial:false}).addTo(map);
 const layer=L.layerGroup().addTo(map);
 const tiles=L.tileLayer('https://service.pdok.nl/kadaster/brt-achtergrondkaart/wmts/v2_0/grijs/EPSG:3857/{matrix}/{x}/{y}.png',{
  matrix:data=>String(data.z).padStart(2,'0'),minZoom:9,maxZoom:19,attribution:'© <a href="https://www.kadaster.nl/">Kadaster</a> · <a href="https://www.pdok.nl/">PDOK</a>'
 }).addTo(map);
 tiles.on('tileerror',()=>{const warning=document.getElementById('map-warning');if(warning){warning.hidden=false;warning.textContent=t('mapError');}});
 return {
  update(buildings){
   layer.clearLayers();const points=[];
   const grouped=new Map();
   for(const b of buildings){
    const key=[b.latitude,b.longitude].join(',');
    if(!grouped.has(key))grouped.set(key,[]);
    grouped.get(key).push(b);
   }
   for(const b of buildings){
    if(!Number.isFinite(b.latitude)||!Number.isFinite(b.longitude))continue;
    const point=[b.latitude,b.longitude];points.push(point);
    const label=document.createElement('span');label.textContent=b.name;
    const status=b.signal==='confirmed'?t('confirmedListing'):b.signal==='hint'?t('leadCheck'):'';
    if(status)label.textContent+=' · '+status;
    const precision={provider_map_pin:'mapProviderPin',official_address_reference:'mapAddressReference'}[b.locationPrecision];
    if(precision)label.textContent+=' · '+t(precision);
    // Spread overlapping icons in pixels without changing source coordinates.
    const group=grouped.get(point.join(','));
    const offset=(group.indexOf(b)-(group.length-1)/2)*26;
    const icon=L.divIcon({className:'ahi-pin '+(b.signal||''),html:'<span></span>',iconSize:[22,22],iconAnchor:[11-offset,11]});
    const marker=L.marker(point,{icon,title:label.textContent,alt:label.textContent}).bindTooltip(label).addTo(layer);
    marker.on('click',()=>onSelect(b.building_id));
   }
   if(points.length)map.fitBounds(points,{animate:false,padding:[35,35],maxZoom:points.length===1?15:12});
  },getView(){return {center:map.getCenter(),zoom:map.getZoom()};},restoreView(view){if(view)map.setView(view.center,view.zoom,{animate:false});},resize(){map.invalidateSize();},destroy(){map.stop();map.remove();}
 };
}
