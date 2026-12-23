// Official page leads only. No unit, price or absence is inferred from these pages.
(function(){
 const pages={},directory='https://codomo.eu/homes/nl/en';
 const groups={'7even':['7EVEN'],europahuis:['Europahuis'],java:['Java Eiland'],sloten:['Sloten'],twin:['Twin 1','Twin 3'],wfc:['WFC Lofts']};
 const fail=error=>({plans:[],error});
 function add(id,provider,name,url,read,extra={}){
  const matches=value=>{try{return new URL(value).href===url}catch{return false}};
  pages[id]={id,building_id:id,provider,name,url,applicationUrl:url,matches,pageOnly:true,...extra,parse(doc){
   const text=doc.body?.innerText||'';
   if(/just a moment|verify you are human|access denied|too many requests/i.test(doc.title+' '+text))return fail('verification');
   if(!matches(doc.location?.href))return fail('structure');
   const result=read(doc,text.replace(/\s+/g,' '));
   return result?{plans:[],...result}:fail('structure');
  }};
 }
 function counts(doc){
  if(!/Choose your new home.*Netherlands.*Codomo/i.test(doc.title))return;
  const labels=new Map();
  for(const el of doc.querySelectorAll('label')){
   const input=el.querySelector('input');
   if(!input||!el.getClientRects().length)continue;
   const m=el.innerText.trim().match(/^(.+?)\s+(\d+)$/);
   if(input.checked&&m?.[1]!=='All homes')return;
   if(!m)continue;
   if(labels.has(m[1]))return;
   labels.set(m[1],Number(m[2]));
   if(m[1]==='All homes'&&!input.checked)return;
  }
  if(!labels.get('All homes'))return;
  const signals={};
  for(const [key,names] of Object.entries(groups)){
   const n=names.reduce((sum,name)=>sum+labels.get(name),0);
   if(Number.isSafeInteger(n)&&n<=labels.get('All homes'))signals['h2s-'+key]=n;
  }
  return Object.keys(signals).length?{signals}:null;
 }
 for(const [key,names] of Object.entries(groups))add('h2s-'+key,'holland2stay','Codomo · '+names.join(' / '),directory,counts,
  {group:'codomo',factsUrl:directory+'/amsterdam/'+(key==='wfc'?'wfc-lofts':key)});
 for(const area of ['City','West']){
  const slug=area.toLowerCase(),place='Amsterdam '+area;
  add('social-'+slug,'social-hub','The Social Hub · '+place,'https://www.thesocialhub.co/amsterdam-'+slug+'/student-stay/',(doc,text)=>{
   if(!doc.title.includes('Student room in Amsterdam '+(area==='City'?'centre':'West'))||!text.includes('All-inclusive student rooms in '+place))return;
   const closed=text.includes('No rooms available in '+place);
   const open=doc.body.innerText.split('\n').some(line=>/^Rooms are available now[.!]?$/i.test(line.trim()))&&text.includes('Book your room today')&&!/no rooms available|fully booked|sold out/i.test(text);
   return {pageSignal:closed?'noHomes':open?'reviewOpening':'noticeOnly'};
  });
 }
 for(const [num,place] of [[5,'Amstel'],[4,'NDSM'],[3,'Zuidas']]){
  const slug='amsterdam-'+place.toLowerCase();
  add('se-'+place.toLowerCase(),'student-experience','Student Experience · '+place,'https://studentexperience.com/locations/'+num+'/'+slug,(doc,text)=>{
   const name='Amsterdam '+place;
   if(!text.includes(name)||!doc.title.includes(place)||!/student experience/i.test(doc.title+' '+text))return;
   const open=!/no studios available|fully booked|sold out|studios are not available/i.test(text)&&(doc.body.innerText.split('\n')).some(line=>new RegExp('^Studios (?:are )?available (?:now )?in '+name+'[.!]?$','i').test(line.trim()));
   return {pageSignal:open?'reviewOpening':'noticeOnly'};
  });
 }
 globalThis.PageWatches=Object.freeze(pages);
})();
