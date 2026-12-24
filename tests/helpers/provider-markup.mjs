// Hand-written selector contracts only. These values are not inventory or proof of a live check.
const page = body => '<html><body>'+body+'</body></html>';
const repeat = (n,render) => Array.from({length:n},(_,i)=>render(i)).join('');
const xior = n => page('<form id="yardi-modal-form">'+repeat(n,i=>
  `<label><input name="room_type" data-room-id="${901+i}" disabled>
  <span class="modal-room-name">Sample ${i}</span>
  <span class="modal-room-price">From €900,00 pm</span>
  <span class="modal-room-unavailable-badge">Not available</span></label>`)+'</form>');

export const studentPage = page(`
 <form id="filterForm">
  <select id="shortstay-location"><option selected value="2">Amsterdam Minervahaven</option></select>
  <select id="shortstay-term">
   <option value="1694">12 Months (01-Sep-2026 - 31-Aug-2027)</option>
   <option value="1665">12 Months (02-Aug-2026 - 01-Aug-2027)</option>
  </select>
 </form>
 <a class="studio" href="https://studentexperience.com/studio-types/10?los=shortstay&amp;academicTermId=1665">
  <span class="studio-title-location">Amsterdam Minervahaven</span>
  <span class="studio-title-type">Sample studio</span>
  <span class="studio-price-label">From</span><span class="studio-price-amount">€ 1.750,00/Month</span>
  <span><i class="fa-ruler-combined"></i>20-25 m²</span>
  <span class="badge-wrap"><span class="badge">1 studio available</span></span>
  <span class="button">I want this studio</span>
 </a>`);

export const unitPage = page(`<table class="availableUnits" id="divFPH_1106316">
 <tr class="AvailUnitRow" id="unitrow_211038">
 <td data-label="Apartment">#6802</td><td data-label="Rent">€ 1.399,00</td>
 <td data-label="Sq.M.">33,78</td><td data-label="Date Available">Available</td>
 <td><button class="UnitSelect">Select</button></td></tr></table>`);
export const examples = {
 'domain-dom.html':page('<div id="floorPlanDataContainer">'+repeat(10,i=>
  `<article id="FP_Detail_${901+i}"><h2 data-selenium-id="FloorPlanName">Type ${i}</h2>
  <div data-selenium-id="Apply_${i}"><button>Get Notified</button></div></article>`)+'</div>'),
 'domain-diemen-dom.html':page('<div id="floorPlanDataContainer"><table><tbody id="divFPRows">'+repeat(6,i=>
  `<tr><td id="FP_Image_${1106316+i}" data-label="Floor Plan">Sample ${i} | Furnished | 1-person max</td>
  <td data-label="Sq.M.">22-30</td><td data-label="Availability">
  ${i?'<button>Get Notified</button>':'<button href="availableunits.aspx?myOlePropertyId=123&amp;floorPlans=1106316">Available</button>'}
  </td></tr>`)+'</tbody></table></div>'),
 'domain-diemen-units-dom.html':unitPage,
 'student-experience-dom.html':studentPage,
 'xior-karspeldreef-dom.html':xior(3),
 'xior-naritaweg-dom.html':xior(4)
};
