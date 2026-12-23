// Building-level signal only. No form fields, booking templates, rents or unit claims.
(function(root){
 const url='https://www.canvas-world.com/en/locations/netherlands/amsterdam/diemen';
 const matches=value=>{try{const u=new URL(value);return u.origin+u.pathname===url&&!u.username&&!u.password&&!u.search;}catch{return false;}};
 function parse(doc){
  const fail=error=>({error,plans:[]});
  if(/access denied|just a moment|verify you are human|too many requests/i.test(doc.title+' '+(doc.body?.innerText||'')))return fail('verification');
  if(!matches(doc.location?.href)||!/(?:Canvas Student Amsterdam Diemen|^Student accommodation in Diemen close to Amsterdam$)/i.test(doc.title))return fail('structure');
  const text=(doc.body?.innerText||'').replace(/\s+/g,' ');
  const closed=/we don[’']t have any homes available at the moment/i.test(text);
  // Require a standalone positive announcement. A question, navigation item,
  // negation or generic registration link cannot establish a reopening.
  const open=(doc.body?.innerText||'').split(/\n/).some(line=>
   /^(?:studios|homes|apartments) (?:are )?available (?:now|to book)[.!]?$/i.test(line.trim()));
  const negative=/\b(?:no|zero|0) (?:studios|homes|apartments) (?:are )?available|fully booked|sold out/i.test(text);
  const action=[...doc.querySelectorAll('a[href]')].some(a=>{
   if(!a.getClientRects().length||a.getAttribute('aria-disabled')==='true'||!/^book (?:now|your home)$/i.test(a.innerText.trim()))return false;
   try{const u=new URL(a.href);return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&
    /^canvas-student-amsterdam-diemen-[a-z0-9-]+\.securerc\.co\.uk$/.test(u.hostname)&&
    u.pathname.endsWith('/oleapplication.aspx')&&!/[{}]/.test(decodeURIComponent(u.href));}catch{return false;}
  });
  if(closed&&!open&&!action)return {pageSignal:'noHomes',plans:[]};
  if(!closed&&!negative&&open&&action)return {pageSignal:'reviewOpening',plans:[]};
  return fail('structure');
 }
 root.CanvasWatch=Object.freeze({id:'canvas-diemen',provider:'campus',building_id:'campus-diemen',name:'Canvas Student · Diemen',url,applicationUrl:url,matches,parse,pageOnly:true});
})(globalThis);
