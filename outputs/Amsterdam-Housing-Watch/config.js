import {providers, getProvider} from './providers/index.js';
// Preserve the legacy domain/campus keys so saved settings and tabs survive.
export const SITES = providers;
import {activeAdapters} from './providers/registry.js';
export const ACTIVE_SITES = activeAdapters;
export const DEFAULT_SETTINGS = {interval: 60, sound: true, campusMode: "single"};
export function loginURL(site) { return SITES[site].url.replace("floorplans.aspx", "guestlogin.aspx"); }
export function expectedLoginURL(url, site) {
  try { const a=new URL(url),b=new URL(loginURL(site));return a.origin===b.origin && a.pathname.toLowerCase()===b.pathname.toLowerCase(); } catch {return false;}
}
export function expectedURL(url, site) {
  try {
    return SITES[site].matches(url);
  } catch { return false; }
}
export function targetNames(site, settings) {return getProvider(site).targetNames(settings);}
