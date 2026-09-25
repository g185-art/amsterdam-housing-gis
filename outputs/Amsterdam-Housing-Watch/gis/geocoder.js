import {validPoint} from './spatial.js';
export const GEOCODE_PREFIX='housingGeocodeV1:';
export const PDOK_ENDPOINT='https://api.pdok.nl/bzk/locatieserver/search/v3_1/free';
const text=value=>String(value ?? '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
export function addressKey(p) {
  return GEOCODE_PREFIX+encodeURIComponent([p.country,text(p.postcode).replaceAll(' ',''),text(p.street),text(p.house_number),text(p.city)].join('|'));
}
export function parsePDOK(data,p) {
  const docs=data?.response?.docs;
  if(!Array.isArray(docs))throw Error('地址服务返回格式无效');
  const matches=docs.filter(d=>d.type==='adres' && text(d.postcode).replaceAll(' ','')===text(p.postcode).replaceAll(' ','')
    && text(d.huis_nlt)===text(p.house_number) && text(d.straatnaam)===text(p.street) && text(d.woonplaatsnaam)===text(p.city));
  // A fuzzy first hit or multiple exact records must not silently become a location.
  if(matches.length!==1)throw Error(matches.length?'地址匹配不唯一，暂不定位':'没有严格匹配的地址，暂不定位');
  const d=matches[0],match=String(d.centroide_ll).match(/^POINT\(\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s*\)$/);
  const point=match?{longitude:Number(match[1]),latitude:Number(match[2])}:null;
  if(!validPoint(point))throw Error('地址服务坐标无效');
  return {...point,source:'PDOK Locatieserver / BAG',source_id:d.id,matched_address:d.weergavenaam,precision:'property_contact_address'};
}
export async function fetchPDOK(property,{fetcher=globalThis.fetch,timeoutMs=8000}={}) {
  const url=new URL(PDOK_ENDPOINT);
  url.searchParams.set('q',property.address);url.searchParams.set('rows','10');
  url.searchParams.append('fq','type:adres');url.searchParams.append('fq','postcode:'+property.postcode);
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);
  try {
    const response=await fetcher(url.href,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});
    if(!response.ok)throw Error('地址服务暂不可用（HTTP '+response.status+'）');
    return parsePDOK(await response.json(),property);
  } finally {clearTimeout(timer);}
}
/** Persistent positive/negative cache. Single service per extension worker. All
 * requests queue globally at <=1/sec and deduplicate by normalized address.
 * A pending timestamp survives worker restart to prevent immediate retry storms. */
export class Geocoder {
  constructor(area,{lookup=fetchPDOK,now=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms)),minIntervalMs=1100,retryMs=3600000}={}) {
    this.area=area;this.lookup=lookup;this.now=now;this.sleep=sleep;this.minIntervalMs=minIntervalMs;this.retryMs=retryMs;
    this.pending=new Map();this.queue=Promise.resolve();this.lastRequest=null;
  }
  async cached(p) {
    const key=addressKey(p),value=(await this.area.get(key))[key];
    if(value?.schema_version!==1 || value.address_key!==key)return null;
    if(value.status==='ok'&&!validPoint(value))return null;
    return value;
  }
  resolve(p) {
    const key=addressKey(p);
    if(this.pending.has(key))return this.pending.get(key);
    const operation=this.queue.then(async()=>{
      const cached=await this.cached(p);
      if(cached?.status==='ok'||cached?.retry_after>this.now())return cached;
      const wait=this.lastRequest===null?0:Math.max(0,this.minIntervalMs-(this.now()-this.lastRequest));
      if(wait)await this.sleep(wait);
      const at=this.now();this.lastRequest=at;
      const base={schema_version:1,address_key:key,address:p.address,requested_at:new Date(at).toISOString()};
      await this.area.set({[key]:{...base,status:'pending',retry_after:at+60000}});
      let value;
      try {value={...base,...await this.lookup(p),status:'ok',geocoded_at:new Date(this.now()).toISOString(),retry_after:null};}
      catch(error){value={...base,status:'error',error:String(error.message || error).slice(0,200),retry_after:this.now()+this.retryMs};}
      await this.area.set({[key]:value});return value;
    });
    this.queue=operation.catch(()=>{});this.pending.set(key,operation);
    operation.then(()=>this.pending.delete(key),()=>this.pending.delete(key));
    return operation;
  }
}
