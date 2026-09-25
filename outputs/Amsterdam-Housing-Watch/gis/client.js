import {localPage,localMonitor,connectLocalMonitor} from '../local-bridge.js';
import {SITES} from '../config.js';
import {buildGISData} from './data.js';
import {loadRegistry} from './registry.js';
export function createGISClient(){
 const extension=location.protocol==='chrome-extension:'&&!!globalThis.chrome?.runtime?.sendMessage;
 let imported={},registry=null;
 const getRegistry=async()=>registry ||= await loadRegistry();
 return {
  extension,
  async read(){
   const properties=await getRegistry();
   if(extension&&!Object.keys(imported).length){
    try{const response=await chrome.runtime.sendMessage({type:'gis-data'});if(response?.error)throw Error(response.error);if(!Array.isArray(response?.features)||!Array.isArray(response?.properties))throw Error('监测响应格式无效');return response;}
    catch(e){return buildGISData({properties,errors:{monitor:e.message},sourceMode:'extension-unavailable'});}
   }
   if(localPage()&&!Object.keys(imported).length){
    try{await connectLocalMonitor();const data=await localMonitor('gis-data');if(!Array.isArray(data?.features)||!Array.isArray(data?.properties))throw Error('Invalid monitoring response');return data;}
    catch(e){return buildGISData({properties,errors:{monitor:e.message},sourceMode:'extension-unavailable'});}
   }
   return buildGISData({properties,histories:imported,state:{enabled:false},sourceMode:Object.keys(imported).length?'import':'preview'});
  },
  async locate(){registry=await loadRegistry();return registry.map(p=>({property_id:p.id,status:p.geocode?'ok':'unlocated'}));},
  importHistory(value){
   if(value?.schema_version!==1||!SITES[value.provider]||!value.listings||Array.isArray(value.listings))throw Error('请选择历史页面导出的监测 JSON');
   if(Object.keys(value.listings).length>10000)throw Error('导入记录过多');
   for(const [key,r] of Object.entries(value.listings))if(!r?.listing||(r.listing.monitor_id || r.listing.provider)!==value.provider||r.listing.listing_id!==key||typeof r.listing.room_type!=='string'||!Array.isArray(r.episodes)||!Array.isArray(r.versions))throw Error('历史文件结构无效');
   if(!Array.isArray(value.events))throw Error('历史事件结构无效');
   imported[value.provider]=value;
  },
  clearImport(){imported={};}
 };
}
