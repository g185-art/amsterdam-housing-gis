import {t} from '../i18n/index.js';
import {CENTRUM,RADII_KM} from './properties.js';
import {insideRadius,validPoint} from './spatial.js';
import {providerInfo,filterBuildings} from './registry.js';
export function createHousingMap(onSelect) {
  const L=globalThis.L;
  if(!L?.map || !L.markerClusterGroup)throw Error(t('mapMissing'));
  const center=[CENTRUM.latitude,CENTRUM.longitude];
  const map=L.map('map',{zoomControl:false,minZoom:9,maxZoom:19,maxBounds:[[52.05,4.45],[52.7,5.4]],maxBoundsViscosity:0.8}).setView(center,11);
  L.control.zoom({position:'topright'}).addTo(map);L.control.scale({position:'bottomright',imperial:false}).addTo(map);
  const tiles=L.tileLayer('https://service.pdok.nl/kadaster/brt-achtergrondkaart/wmts/v2_0/grijs/EPSG:3857/{matrix}/{x}/{y}.png',{
    matrix:data=>String(data.z).padStart(2,'0'),minZoom:9,maxZoom:19,maxNativeZoom:19,
    bounds:[[50.5,3],[54,7.5]],noWrap:true,keepBuffer:1,
    attribution:'© <a href="https://www.kadaster.nl/">Kadaster</a> · <a href="https://www.pdok.nl/">PDOK BRT</a>'
  }).addTo(map);
  let tileErrors=0;
  tiles.on('tileerror',()=>{tileErrors++;document.getElementById('tile-error').hidden=false;});
  tiles.on('loading',()=>{tileErrors=0;});tiles.on('load',()=>{if(!tileErrors)document.getElementById('tile-error').hidden=true;});
  const rings=L.layerGroup().addTo(map),references=L.markerClusterGroup({maxClusterRadius:20,showCoverageOnHover:false,spiderfyOnMaxZoom:true}).addTo(map);
  const clusters=L.markerClusterGroup({maxClusterRadius:45,showCoverageOnHover:false,spiderfyOnMaxZoom:true,removeOutsideVisibleBounds:true}).addTo(map);
  L.circleMarker(center,{radius:4,color:'#53656d',fillColor:'white',fillOpacity:1,weight:2}).bindTooltip(CENTRUM.label).addTo(map);
  const markers=new Map(),buildingMarkers=new Map();
  let lastSignature=null;
  const toggle=(layer,show)=>show?map.addLayer(layer):map.removeLayer(layer);
  function draw(data,features,settings) {
    const signature=JSON.stringify([data.properties,features,settings]);
    if(signature===lastSignature)return;lastSignature=signature;
    rings.clearLayers();references.clearLayers();clusters.clearLayers();markers.clear();buildingMarkers.clear();
    for(const radius of RADII_KM)L.circle(center,{radius:radius*1000,color:radius===settings.radiusKm?'#377e72':'#879f96',weight:radius===settings.radiusKm?1.8:1,dashArray:radius===settings.radiusKm?null:'5 7',fillOpacity:radius===settings.radiusKm?.015:0,interactive:false}).addTo(rings);
    for(const p of filterBuildings(data.properties,settings).filter(p=>p.geocode)){
      const provider=providerInfo(p.provider);
      const marker=L.marker([p.geocode.latitude,p.geocode.longitude],{icon:L.divIcon({className:'property-pin',html:`<span style="--provider-color:${provider.color}">${provider.short}</span>`,iconSize:[28,28],iconAnchor:[14,14]}),title:p.building+' · '+provider.name});
      marker.on('click',()=>onSelect({kind:'property',property:p}));references.addLayer(marker);buildingMarkers.set(p.id,marker);
    }
    for(const f of features){const p=f.properties;
      const marker=L.marker([p.latitude,p.longitude],{icon:L.divIcon({className:'housing-pin'+(p.current_available?'':' is-stale'),html:`<span style="--pin-color:${providerInfo(p.provider).color}"></span>`,iconSize:[20,20],iconAnchor:[10,10]}),title:p.room_type});
      marker.on('click',()=>onSelect({kind:'listing',listing:p}));clusters.addLayer(marker);markers.set(f.id,marker);
    }
    toggle(rings,settings.showRings);toggle(references,settings.showProperties);toggle(clusters,settings.showListings);toggle(tiles,settings.showBasemap);
    if(!settings.showBasemap)document.getElementById('tile-error').hidden=true;
  }
  function home(){map.fitBounds(L.latLng(center).toBounds(21000),{padding:[20,20]});}
  home();
  return {draw,home,selectBuilding(id){const marker=buildingMarkers.get(id);if(marker){if(!map.hasLayer(references))map.addLayer(references);map.setView(marker.getLatLng(),16);marker.fire('click');}},select(id){const marker=markers.get(id);if(marker){if(!map.hasLayer(clusters))map.addLayer(clusters);clusters.zoomToShowLayer(marker,()=>{marker.fire('click');});}},destroy(){map.remove();}};
}
