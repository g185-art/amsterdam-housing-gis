const parserResults=[];
function test(name,fn){try{fn();parserResults.push('PASS '+name);}catch(e){parserResults.push('FAIL '+name+': '+e.message);}}
function equal(actual,expected){if(actual!==expected)throw new Error(JSON.stringify({actual,expected}));}
const doc=html=>new DOMParser().parseFromString('<html><head></head><body>'+html+'</body></html>','text/html');
// Reduced fixtures retain the exact selectors/attribute combinations observed
// in official browser pages. Positive controls below are synthetic variants.
const domain=(button)=>`<div id="floorPlanDataContainer"><div id="FP_Detail_1101569" aria-hidden="true"><h2 data-selenium-id="FloorPlanName">Standard Studio<span></span></h2><div data-selenium-id="FloorPlanAvailability"></div><table><tr><td data-selenium-id="Rent_7">€ 498</td></tr><tr><td data-selenium-id="Apply_7">${button}</td></tr></table></div></div>`;
const notified='<button data-selenium-id="ApplyNow" data-function="contactUsLink">Get Notified</button>';
const campus=(button)=>`<div id="floorPlanDataContainer"><table><tbody id="divFPRows"><tr><td data-label="Floor Plan">Furnished Student Apartment - 1 Person</td><td data-label="Rent">€ 621 - € 906 /MO</td><td data-label="Availability">${button}</td></tr></tbody></table><div id="accordionFPTable">Furnished Student Apartment - 1 Person Get Notified</div></div>`;
test('OurDomain hidden tab is parsed; ApplyNow attribute is NOT availability',()=>{let r=HousingParser.parse(doc(domain(notified)),'domain');equal(r.plans[0].status,'unavailable');equal(r.plans[0].name,'Standard Studio');});
test('OurCampus observed table, no mobile duplicate',()=>{let r=HousingParser.parse(doc(campus(notified)),'campus');equal(r.plans.length,1);equal(r.plans[0].status,'unavailable');});
test('Synthetic Select Apartment control triggers availability',()=>equal(HousingParser.parse(doc(domain('<a href="availableunits.aspx">Select Apartment</a>')),'domain').plans[0].status,'available'));
test('Synthetic View Available Units control triggers availability',()=>equal(HousingParser.parse(doc(campus('<button>View Available Units</button>')),'campus').plans[0].status,'available'));
test('Disabled Apply Now is not available',()=>equal(HousingParser.parse(doc(domain('<button disabled>Apply Now</button>')),'domain').plans[0].status,'unknown'));
test('Hidden Apply Now does not conflict with Get Notified',()=>equal(HousingParser.parse(doc(domain('<button style="display: none">Apply Now</button>'+notified)),'domain').plans[0].status,'unavailable'));
test('Conflicting availability controls are unknown',()=>equal(HousingParser.parse(doc(domain('<button>Apply Now</button>'+notified)),'domain').plans[0].status,'unknown'));
test('Missing button region is unknown, not empty',()=>equal(HousingParser.parse(doc(domain('')),'domain').plans[0].status,'unknown'));
test('New unrecognized booking label produces attention',()=>equal(HousingParser.parse(doc(campus('<button>Choose your future home</button>')),'campus').plans[0].status,'unknown'));
test('Challenge page is verification error',()=>equal(HousingParser.parse(doc('<title>Just a moment...</title><p>Enable JavaScript and cookies</p>'),'domain').error,'verification'));
test('Empty response is error',()=>equal(HousingParser.parse(doc(''),'domain').error,'structure'));
test('Marketing/header availability does not trigger a match',()=>equal(HousingParser.parse(doc('<h1>Available Now! Apply Now!</h1>'+domain(notified)),'domain').plans[0].status,'unavailable'));
test('Zero units is unavailable',()=>equal(HousingParser.parse(doc(campus('<span>0 units available</span>')),'campus').plans[0].status,'unavailable'));
document.getElementById('results').textContent=parserResults.join('\n')+'\n\n'+parserResults.filter(r=>r.startsWith('PASS')).length+'/'+parserResults.length+' passed';
