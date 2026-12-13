export function isLocalMonitorSender(sender){
 try{const u=new URL(sender.url);return sender.frameId===0&&Number.isInteger(sender.tab?.id)&&u.origin==='http://127.0.0.1:8765'&&['/','/gis.html','/dashboard.html','/validation.html'].includes(u.pathname);}catch{return false;}
}
export function publicMonitorState(s){return {enabled:s.enabled,settings:{targetIds:s.settings?.targetIds,interval:s.settings?.interval,sound:s.settings?.sound,campusMode:s.settings?.campusMode},sites:s.sites,events:s.events,lastTick:s.lastTick,noticeError:s.noticeError};}
