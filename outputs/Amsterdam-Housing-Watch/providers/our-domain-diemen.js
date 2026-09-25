/* Read-only adapter. Registered separately until scheduler migration is verified. */
(function(root) {
  'use strict';
  const {clean,inspectAvailability,page}=root.RentCafe;
  const adapter={
    id:'domain-diemen', provider:'domain', building_id:'domain-diemen',
    name:'OurDomain · Diemen',building:'OurDomain Amsterdam Diemen',city:'Diemen',
    url:'https://thisisourdomain.securerc.co.uk/onlineleasing/ourdomain-amsterdam-diemen/floorplans.aspx',
    allocation_mode:'first_come_first_served',legacy_waitlist_exception:true,
    speed_sensitive:'conditional',monitor_priority:'high',
    allocation_note:'Public availability is monitored, but some inventory may still be subject to legacy waiting-list priority.',
    discoverAll:true,
    matches(value){try {const a=new URL(value),b=new URL(this.url);return a.origin===b.origin&&a.pathname.toLowerCase()===b.pathname.toLowerCase();}catch{return false;}},
    targetNames(){return [];},
    parse(doc){
      const checked=page(doc);if(checked.error)return checked;
      const plans=[],ids=new Set();
      for(const row of checked.container.querySelectorAll('#divFPRows > tr')){
        const name=clean(row.querySelector('[data-label="Floor Plan"]')?.textContent);
        const sourceId=row.querySelector('[id^="FP_Image_"]')?.id.replace('FP_Image_','') || null;
        if(!name || !sourceId || ids.has(sourceId))return {error:'structure',message:'Incomplete or duplicate floorplan identity',plans:[]};
        ids.add(sourceId);
        plans.push({sourceId,name,...inspectAvailability(row.querySelector('[data-label="Availability"]'),row),
          rent:clean(row.querySelector('[data-label="Rent"]')?.textContent),...root.RentCafe.measurements(row.querySelector('[data-label="Sq.M."]')?.textContent),furnished:/Unfurnished/i.test(name)?false:/Furnished/i.test(name)?true:null,capacity:/1-person max/i.test(name)?1:null,depositRaw:clean(row.querySelector('[data-label="Deposit"]')?.textContent),bookingUrl:root.RentCafe.bookingPage(row.querySelector('[data-label="Availability"] button'),this.url),count:'',priceLocale:'nl-NL'});
      }
      return plans.length?{error:null,plans}:{error:'structure',message:'No verified floorplan table',plans:[]};
    },
    normalize(plan,at){
      const base=root.HousingListing.fromFloorplan(adapter,plan,at);
      return {...base,provider:'domain',listing_id:'domain:diemen:'+base.listing_id.split(':').slice(1).join(':'),legacy_waitlist_exception:true,allocation_note:this.allocation_note};
    },
    parseUnits:root.RentCafe.parseUnits,
    enrich(doc,result,fetcher){return root.RentCafe.enrich(doc,result,this,fetcher);},
    focus(doc,name){const row=Array.from(doc.querySelectorAll('#divFPRows > tr')).find(r=>clean(r.querySelector('[data-label="Floor Plan"]')?.textContent)===name);row?.scrollIntoView({block:'center'});}
  };
  root.HousingProviders[adapter.id]=Object.freeze(adapter);
})(globalThis);
