import './providers/canvas.js';
import './providers/page-sources.js';
import {providers, getProvider} from './providers/index.js';
// Preserve the legacy domain/campus keys so saved settings and tabs survive.
export const SITES=providers;
export const WATCH_SITES = Object.freeze({...providers,'canvas-diemen':globalThis.CanvasWatch,...globalThis.PageWatches});
import {activeAdapters,TARGETS} from './providers/registry.js';
export const ACTIVE_SITES = activeAdapters;
export function loginURL(site) { return SITES[site].url.replace("floorplans.aspx", "guestlogin.aspx"); }
export function expectedLoginURL(url, site) {
  try { const a=new URL(url),b=new URL(loginURL(site));return a.origin===b.origin && a.pathname.toLowerCase()===b.pathname.toLowerCase(); } catch {return false;}
}
export function expectedURL(url, site) {
  try {
    return WATCH_SITES[site].matches(url);
  } catch { return false; }
}
export function targetNames(site, settings) {return getProvider(site).targetNames(settings);}

// Existing installations without a selection retain their original scheduler.
// Narrow desktop builds never gain additional hosts or the optional page watcher.
export const OPTIONS=Object.freeze(ACTIVE_SITES===activeAdapters?
 {...ACTIVE_SITES,...Object.fromEntries(Object.values(TARGETS).filter(t=>t.localOnly).map(t=>[t.id,providers[t.id]])),'canvas-diemen':globalThis.CanvasWatch,...globalThis.PageWatches}:ACTIVE_SITES);
// Only new local installs start with all seven choices. Keep restricted
// builds, old profiles and the public inventory registry scoped separately.
export const DEFAULT_SETTINGS = {interval:60,sound:true,campusMode:"single",targetIds:Object.keys(OPTIONS).filter(id=>!globalThis.PageWatches[id])};
export function selectedIds(s){
 const ids=s?.settings?.targetIds;
 return ids===undefined?Object.keys(ACTIVE_SITES):Object.keys(OPTIONS).filter(id=>Array.isArray(ids)&&ids.includes(id));
}
// One dedicated tab per shared directory. Selection remains per building.
export function watchKey(s,id){
 const group=OPTIONS[id]?.group;
 return group?selectedIds(s).find(k=>OPTIONS[k].group===group):id;
}
export function validateSelection(ids){
 if(!Array.isArray(ids)||!ids.length||ids.length>Object.keys(OPTIONS).length||
    ids.some(id=>!Object.hasOwn(OPTIONS,id))||new Set(ids).size!==ids.length)throw Error('Invalid monitoring selection');
 return [...ids];
}
