(function(root) {
  "use strict";
  const {clean, inspectAvailability, page} = root.RentCafe;
  const metadata = {
  "name": "Canvas Student · Diemen (OurCampus)",
  "url": "https://new-ourcampus-amsterdam-diemen-rentcafewebsiteuk.securerc.co.uk/onlineleasing/new-ourcampus-amsterdam-diemen/floorplans.aspx",
  "city": "Diemen",
  "building": "OurCampus Amsterdam Diemen",
  "targets": [
    "Standard+ Studio Apartment - 1 Person",
    "Furnished Student Apartment - 1 Person"
  ]
};
  const adapter = {
    id: "campus", ...metadata,
    matches(url) {try {const a=new URL(url), b=new URL(metadata.url);return a.origin===b.origin && a.pathname.toLowerCase()===b.pathname.toLowerCase();} catch {return false;}},
    targetNames(settings = {}) {if(settings.campusMode === 'basic') return [metadata.targets[1]];
      if(settings.campusMode === 'all') return [...metadata.targets, 'Furnished Student Apartment - 2 Person'];
      return metadata.targets;},
    parse(doc) {
      const checked=page(doc);
      if(checked.error) return checked;
      const {container}=checked, plans=[];
      for (const row of container.querySelectorAll('#divFPRows > tr')) {
        const name = clean(row.querySelector('[data-label="Floor Plan"]')?.textContent);
        if (!name) continue;
        plans.push({name, ...inspectAvailability(row.querySelector('[data-label="Availability"]'), row), rent:clean(row.querySelector('[data-label="Rent"]')?.textContent), count:""});
      }

      if(!plans.length) return {error:'structure',message:'网站房型结构发生变化，需检查解析规则。',plans:[]};
      return {error:null, plans};
    },
    normalize(plan, observedAt) {return root.HousingListing.fromFloorplan(adapter, plan, observedAt);},
    focus(doc, name) {const row=Array.from(doc.querySelectorAll('#divFPRows > tr')).find(e=>clean(e.querySelector('[data-label="Floor Plan"]')?.textContent)===name);
      if(row){row.scrollIntoView({block:'center'});row.style.outline='3px solid #176952';}}
  };
  root.HousingProviders[adapter.id] = Object.freeze(adapter);
})(globalThis);
