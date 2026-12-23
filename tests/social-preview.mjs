// Run after build-edge.mjs. No JavaScript execution or authenticated browser required.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const base='https://amsterdam-housing-intelligence.housing-watch.workers.dev/',path='website/ahi-social-v1.png';
const html=await readFile('work/website-dist/index.html','utf8');
const image=await readFile('work/website-dist/'+path);
assert.equal(image.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
assert.deepEqual([image.readUInt32BE(16),image.readUInt32BE(20)],[1200,630]);
function check(text){
 const head=text.split('</head>')[0];
 assert.ok(head.includes('<link rel="canonical" href="'+base+'">'));
 function tag(key){
  const matches=[...head.matchAll(new RegExp('<meta '+(key.startsWith('og:')?'property':'name')+'="'+key+'" content="([^"]+)"','g'))];
  assert.equal(matches.length,1,key);
  return matches[0][1];
 }
 for(const [key,value] of Object.entries({url:base,type:'website',site_name:'Amsterdam Housing Intelligence',image:base+path,'image:width':'1200','image:height':'630','image:type':'image/png'}))assert.equal(tag('og:'+key),value);
 assert.equal(tag('twitter:card'),'summary_large_image');
 for(const key of ['title','description','image','image:alt'])assert.equal(tag('twitter:'+key),tag('og:'+key));
}
check(html);
console.log('PASS static metadata and PNG',image.length);
if(process.argv.includes('--public')){
 for(const agent of ['AHI-ReleaseCheck/1.0','LinkedInBot/1.0','Twitterbot/1.0','facebookexternalhit/1.1']){
  for(const asset of ['',path]){
   const res=await fetch(base+asset,{headers:{'user-agent':agent},redirect:'manual',signal:AbortSignal.timeout(20000)});
   console.log(agent,asset||'/',res.status,res.headers.get('content-type'));
   assert.equal(res.status,200);
   assert.notEqual(res.headers.get('cf-mitigated'),'challenge');
   assert.doesNotMatch(res.headers.get('x-robots-tag')||'',/noindex|noimageindex|nosnippet/i);
   assert.equal(res.headers.get('content-type').split(';')[0],asset?'image/png':'text/html');
   if(asset)assert.ok(image.equals(Buffer.from(await res.arrayBuffer())));
   else check(await res.text());
  }
 }
}
