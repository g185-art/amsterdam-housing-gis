(function(root) {
  "use strict";
  const {clean, inspectAvailability, page} = root.RentCafe;
  const metadata = {
  "name": "OurDomain · South East",
  "url": "https://southeast-thisisourdomain.securerc.co.uk/onlineleasing/ourdomain-amsterdam-south-east/floorplans.aspx",
  "city": "Amsterdam",
  "building": "OurDomain Amsterdam South East",
  "targets": [
    "Standard Studio"
  ]
};
  const adapter = {
    id: "domain", ...metadata, building_id:"domain-south-east",
    allocation_mode:"first_come_first_served",speed_sensitive:true,monitor_priority:"high",discoverAll:true,
    matches(url) {try {const a=new URL(url), b=new URL(metadata.url);return a.origin===b.origin && a.pathname.toLowerCase()===b.pathname.toLowerCase();} catch {return false;}},
    targetNames(settings = {}) {return metadata.targets;},
    parse(doc) {
      const checked=page(doc);
      if(checked.error) return checked;
      const {container}=checked, plans=[], ids=new Set();
      for (const card of container.querySelectorAll('[id^="FP_Detail_"]')) {
        const heading = card.querySelector('[data-selenium-id="FloorPlanName"]');
        if (!heading || ids.has(card.id)) return {error:'structure',message:'Incomplete or duplicate floorplan',plans:[]};
        ids.add(card.id);
        // The title can also contain a count, so prefer its own text node.
        const name = clean(Array.from(heading.childNodes).filter(n => n.nodeType === 3).map(n => n.textContent).join(" ")) || clean(heading.textContent);
        const cell = card.querySelector('[data-selenium-id^="Apply_"]');
        const result = inspectAvailability(cell, card);
        const count = clean(card.querySelector('[data-selenium-id="FloorPlanAvailability"]')?.textContent);
        result.fingerprint += "|" + count;
        plans.push({sourceId:card.id.replace("FP_Detail_", ""), name, ...result, rent:clean(card.querySelector('[data-selenium-id^="Rent_"]')?.textContent), count,priceLocale:'nl-NL',bookingUrl:root.RentCafe.bookingPage(cell?.querySelector('button'),this.url),furnished:/Furnished/i.test(name)?true:null});
      }

      if(!plans.length) return {error:'structure',message:'网站房型结构发生变化，需检查解析规则。',plans:[]};
      return {error:null, plans};
    },
    parseUnits:root.RentCafe.parseUnits,
    enrich(doc,result,fetcher){return root.RentCafe.enrich(doc,result,this,fetcher);},
    normalize(plan, observedAt) {return root.HousingListing.fromFloorplan(adapter, plan, observedAt);},
    focus(doc, name) {const card = Array.from(doc.querySelectorAll('[id^="FP_Detail_"]')).find(e => {
        const h=e.querySelector('[data-selenium-id="FloorPlanName"]');
        return h && clean(Array.from(h.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent).join(' '))===name;
      });
      if(card){const tab=Array.from(doc.querySelectorAll('#floorplansLink a')).find(a=>a.getAttribute('href')==='#'+card.id);tab?.click();card.scrollIntoView({block:'center'});}}
  };
  root.HousingProviders[adapter.id] = Object.freeze(adapter);
})(globalThis);
