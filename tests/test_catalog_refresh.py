import datetime as dt, json, unittest
from pathlib import Path
from catalog_refresh.refresh import refresh, sources, CATALOG
from catalog_refresh.adapters import read_rooms, scoped_facts
from catalog_refresh.transport import request_allowed
class Tests(unittest.TestCase):
 def setUp(self):
  self.catalog=json.loads(CATALOG.read_text())
  self.url="https://www.thisisourdomain.nl/amsterdam-south-east-apartments/standard-studio"
  self.rid="domain-south-east:type:1101569"
  self.html="<h1>Standard Studio</h1><p>Base Rent From</p><p>€ 520.20</p><p>p/m</p><p>Service Charges</p><p>€ 180</p><p>p/m</p><p>Size</p><p>20.8 - 21.4 m²</p><p>Suitable for</p><p>1 person</p>"
  self.policy={"sources":{self.url:{"automatic_access":True,"access_evidence":"fixture approval, no network","minimum_interval_minutes":60,"public_republication":True,"publication_evidence":"fixture only","publish_fields":["rent_min","capacity","size_min_m2","size_max_m2"]}}}
  self.now=dt.datetime(2026,12,22,tzinfo=dt.timezone.utc)
 def test_policy_default_no_fetch(self):
  r,p=refresh(self.catalog,{}, {},self.now,lambda _:self.fail("Unapproved network request"))
  self.assertFalse(p["facts"]);self.assertTrue(all(x=="approval_required" for x in r["sources"].values()))
 def test_two_observations_and_interval(self):
  calls=[];state={}
  def read(url):calls.append(url);return self.html
  _,p=refresh(self.catalog,self.policy,state,self.now,read);self.assertFalse(p["facts"])
  _,p=refresh(self.catalog,self.policy,state,self.now+dt.timedelta(minutes=10),read);self.assertFalse(p["facts"]);self.assertEqual(len(calls),1)
  _,p=refresh(self.catalog,self.policy,state,self.now+dt.timedelta(hours=1),read)
  self.assertEqual(next(x["value"] for x in p["facts"] if x["field"]=="rent_min"),520.2)
  self.assertTrue(all(x["room_id"]==self.rid and "evidence" not in x for x in p["facts"]))
  self.assertFalse(any("availability" in x for x in p["facts"]))
  self.assertEqual(len(calls),2)
  _,p=refresh(self.catalog,self.policy,state,self.now+dt.timedelta(hours=2),lambda _: "<h1>Access denied</h1>")
  self.assertTrue(p["facts"]);self.assertEqual(next(x for x in p["facts"] if x["field"]=="rent_min")["checked_at"],"2026-12-22T01:00:00Z");self.assertTrue(state["attempts"][self.url]["paused"])
  refresh(self.catalog,self.policy,state,self.now+dt.timedelta(hours=3),lambda _:self.fail("Paused target fetched"))
 def test_missing_breaks_streak(self):
  state={}
  refresh(self.catalog,self.policy,state,self.now,lambda _:self.html)
  refresh(self.catalog,self.policy,state,self.now+dt.timedelta(hours=1),lambda _:self.html.replace("€ 520.20","€ 1,11.39"))
  _,p=refresh(self.catalog,self.policy,state,self.now+dt.timedelta(hours=2),lambda _:self.html)
  self.assertFalse(any(x["field"]=="rent_min" for x in p["facts"]))
 def test_publication_needs_separate_evidence(self):
  self.policy["sources"][self.url]["publication_evidence"]=""
  _,p=refresh(self.catalog,self.policy,{},self.now,lambda _:self.fail("Invalid policy must not fetch"))
  self.assertFalse(p["facts"])
 def test_no_guessing_prices(self):
  for text in ["Base Rent From € 1,11.39 p/m","Service Charges € 180","Base Rent From € 500 p/m\nBase Rent From € 700 p/m"]:
   self.assertNotIn("rent_min",scoped_facts(text,"domain"))
 def test_discovery_and_room_scope(self):
  rooms=[{"id":"x:type:1","name":"Comfy"},{"id":"x:type:2","name":"Comfy (2 pers)"}]
  html="<h3>Comfy</h3><p>30m²</p><p>From € 932 per month</p><h3>Comfy (2 pers)</h3><p>31m²</p><p>From € 950 per month</p><p>Allow 2 persons in the room</p><h3>New Studio</h3><p>40m²</p><p>From € 1200 per month</p><h3>Let's book your room</h3><p>Now € 999</p>"
  found,new=read_rooms(html,"xior",rooms)
  self.assertEqual(found["x:type:1"]["rent_min"]["value"],932)
  self.assertEqual(found["x:type:2"]["capacity"]["value"],2)
  self.assertEqual(new[0]["name"],"New Studio")
  self.assertNotIn("availability",found["x:type:1"])
 def test_student_experience_table_dated_price(self):
  rooms=[{"id":"se:type:1","name":"Studio type 1"}]
  html="<h1>Price overview</h1><p>Your studio is unfurnished. A private kitchen and bathroom are provided.</p><table><tr><th>Studio type</th><th>m²</th><th>Rental price excl service costs</th></tr><tr><td>1</td><td>21,1</td><td>€ 816 - € 864</td></tr></table>"
  args=("student-experience",rooms,"https://studentexperience.com/studios-ndsm",self.now)
  found,_=read_rooms(html+"<p>Prices from 01-07-2026</p>",*args)
  self.assertEqual(found["se:type:1"]["rent_max"]["value"],864)
  self.assertEqual(found["se:type:1"]["size_m2"]["value"],21.1)
  found,_=read_rooms(html+"<p>Prices valid from 01-03-2025</p>",*args)
  self.assertNotIn("rent_min",found["se:type:1"])
 def test_canvas_brochure_no_booking(self):
  rooms=[{"id":"campus:type:1","name":"1-Person Studio"}]
  html="<p>Your own apartment with a private bathroom and kitchen</p><h4>1-PERSON STUDIO</h4><p>Single occupancy Private room 26-39 sqm</p><p>Furnished apartments with modern kitchen</p><p>Private bathroom</p><h4>2-PERSON STUDIO</h4><p>1 - 2 occupants Private room 41-55 sqm</p>"
  found,new=read_rooms(html,"campus",rooms)
  self.assertEqual(found["campus:type:1"]["capacity"]["value"],1)
  self.assertEqual(found["campus:type:1"]["size_max_m2"]["value"],39)
  self.assertTrue(found["campus:type:1"]["private_kitchen"]["value"])
  self.assertEqual(new[0]["name"],"2-PERSON STUDIO")
 def test_alternate_criteria_price_only(self):
  html="<h3>Studio Suite</h3><p>Starting at €1,111.39 per month excluding service charges</p><h3>Different room</h3><p>Starting at €900 per month excluding service charges</p>"
  room={"id":"domain:type:1","name":"Studio Suite (monthly income required)","rent_source_url":"https://www.thisisourdomain.nl/amsterdam-south-east/criteria"}
  found,_=read_rooms(html,"domain",[room],"https://www.thisisourdomain.nl/amsterdam-south-east/criteria")
  self.assertEqual(found["domain:type:1"]["rent_min"]["value"],1111.39)
  self.assertEqual(len(found["domain:type:1"]),1)
 def test_realistic_minervahaven_plain_card_inclusive(self):
  rooms=[{"id":"se:type:core","name":"Core"},{"id":"se:type:prestige","name":"Prestige"}]
  html="<h1>Amsterdam Minervahaven</h1><div>Core</div><div>20-22 m²</div><div>Price includes VAT, electricity, water</div><div>From € 1.550,00/Month</div><div>Prestige</div><div>21-30 m²</div><div>Price includes VAT, electricity, water</div><div>From € 1.849,00/Month</div><h2>Prices</h2><div>Core</div>"
  found,_=read_rooms(html,"student-experience",rooms,"https://studentexperience.com/student-housing/amsterdam/minervahaven/",self.now)
  self.assertEqual(found["se:type:core"]["rent_min"]["value"],1550)
  self.assertEqual(found["se:type:prestige"]["rent_min"]["value"],1849)
 def test_full_money_tokens_and_monthly_basis(self):
  self.assertEqual(scoped_facts("Base Rent From\n€ 1 111,39\np/m","domain")["rent_min"]["value"],1111.39)
  for raw in ["Base Rent From € 1,11.39 p/m","Base Rent From € 400 per week","Base Rent From € 1 11,39 p/m","Base Rent From € 400"]:
   self.assertNotIn("rent_min",scoped_facts(raw,"domain"))
 def test_faq_capacity_and_negative_allowance(self):
  room={"id":"r","name":"Core"}
  html="<p>All Student Experience studios are designed for single occupation only.</p><p>It's not possible to request housing allowance for Student Experience Amsterdam Minervahaven.</p>"
  facts,_=read_rooms(html,"student-experience",[room],"https://studentexperience.com/faq/amsterdam-minervahaven",self.now)
  self.assertEqual(facts["r"]["capacity"]["value"],1)
  self.assertIs(facts["r"]["allowance_claim"]["value"],False)
  facts,_=read_rooms(html,"student-experience",[room],"https://studentexperience.com/faq/amsterdam-amstel",self.now)
  self.assertNotIn("allowance_claim",facts["r"])
 def test_keep_last_confirmed_when_new_candidate_changes(self):
  state={}
  for h in (0,1):refresh(self.catalog,self.policy,state,self.now+dt.timedelta(hours=h),lambda _:self.html)
  next_html=self.html.replace("520.20","550.20")
  _,p=refresh(self.catalog,self.policy,state,self.now+dt.timedelta(hours=2),lambda _:next_html)
  self.assertEqual(next(x["value"] for x in p["facts"] if x["field"]=="rent_min"),520.2)
  _,p=refresh(self.catalog,self.policy,state,self.now+dt.timedelta(hours=3),lambda _:next_html)
  self.assertEqual(next(x["value"] for x in p["facts"] if x["field"]=="rent_min"),550.2)
 def test_title_mismatch_rejected(self):
  rooms=[{"id":"r","name":"Executive Studio | Furnished"}]
  with self.assertRaises(ValueError):
   read_rooms("<h1>Studios</h1><p>Base Rent From</p><p>€ 1000</p><p>p/m</p>","domain",rooms,"https://www.thisisourdomain.nl/amsterdam-diemen-apartments/executive-studio-diemen---short-stay",self.now)
 def test_browser_transport_permitted_resources(self):
  doc="https://www.canvas-world.com/en/locations/netherlands/amsterdam/diemen"
  args=(doc,["https://cdn.example.test"],["https://www.canvas-world.com/static-room-data.json"])
  self.assertTrue(request_allowed(doc,"GET","document",True,*args))
  self.assertTrue(request_allowed("https://www.canvas-world.com/site.js","GET","script",False,*args))
  self.assertTrue(request_allowed("https://cdn.example.test/style.css","GET","stylesheet",False,*args))
  self.assertTrue(request_allowed("https://www.canvas-world.com/static-room-data.json","GET","xhr",False,*args))
  for u,m,r,n in [(doc,"POST","document",True),("https://www.canvas-world.com/booking","GET","document",True),("https://www.canvas-world.com/availability","GET","xhr",False),("https://tracking.example.test/a","GET","script",False)]:
   self.assertFalse(request_allowed(u,m,r,n,*args))
 def test_ndsm_prices_from_old_date(self):
  room={"id":"r","name":"Studio type 1"}
  html="<table><tr><th>Studio type</th><th>m²</th><th>Rental price excl service costs</th></tr><tr><td>1</td><td>23,9</td><td>€ 898</td></tr></table><p>Prices from 01-02-2025</p>"
  found,_=read_rooms(html,"student-experience",[room],"https://studentexperience.com/studios-ndsm",self.now)
  self.assertNotIn("rent_min",found["r"])
  self.assertEqual(found["r"]["size_m2"]["value"],23.9)
 def test_diemen_euro_missing_exact_source(self):
  room={"id":"r","name":"Superior Studio 1-person max. | Furnished"}
  html="<h1>Superior Studio Diemen</h1><p>Base Rent From</p><p>1058.95</p><p>p/m</p><p>Size</p><p>22 - 30 m²</p>"
  found,_=read_rooms(html,"domain",[room],"https://www.thisisourdomain.nl/amsterdam-diemen-apartments/superior-studio-diemen")
  self.assertEqual(found["r"]["rent_min"]["value"],1058.95)
  self.assertNotIn("rent_min",scoped_facts("Base Rent From 1058.95 p/m","domain"))
 def test_twin_bedrooms_disambiguate(self):
  rs=[{"id":f"h2s-twin:type:twin-1-{n}-bedrooms","name":f"Twin 1 · {n} bedrooms"} for n in (2,3,4)]
  html="<h3>Apartment</h3><p>73–97 m²</p><p>2 bedrooms</p><h3>Apartment</h3><p>98–113 m²</p><p>3 bedrooms</p><h3>Apartment</h3><p>110–126 m²</p><p>4 bedrooms</p>"
  found,_=read_rooms(html,"holland2stay",rs,"https://codomo.eu/homes/nl/en/amsterdam/twin")
  self.assertEqual(len(found),3);self.assertEqual(found[rs[1]["id"]]["size_min_m2"]["value"],98)
  self.assertNotIn("capacity",found[rs[1]["id"]])
 def test_diemen_fee_overview(self):
  rs=[{"id":"domain-diemen:type:1113962","name":"Superior Studio | Furnished"},{"id":"domain-diemen:type:1106316","name":"Executive Studio | Furnished"}]
  html="<h2>Superior Studio Diemen</h2><h3>Service costs</h3><h3>192</h3><h2>Executive Studio Diemen</h2><h3>Service costs</h3><h3>€ 320 - 380</h3>"
  found,_=read_rooms(html,"domain",rs,"https://www.thisisourdomain.nl/amsterdam-diemen/apartments-studios")
  self.assertEqual(found[rs[0]["id"]]["service_cost_min"]["value"],192)
  self.assertEqual(found[rs[1]["id"]]["service_cost_max"]["value"],380)
 def test_southeast_duplicate_fee_names(self):
  rs=[{"id":"r1","name":"Executive Plus Studio (monthly income required)","furnished":False},{"id":"r2","name":"Executive Plus Studio - Furnished (monthly income required)","furnished":True}]
  html="<h2>SERVICE CHARGES UNFURNISHED APARTMENTS & STUDIOS</h2><h3>Executive Plus Studio</h3><p>Total services charges (finishing + recoverable service cost)</p><p>€190.79 - €194.69</p><h2>SERVICE CHARGES FURNISHED STUDIOS</h2><h3>Executive Plus Studio</h3><p>Total services charges (finishing + recoverable service cost)</p><p>€181.66 - €184.36</p>"
  found,_=read_rooms(html,"domain",rs,"https://www.thisisourdomain.nl/amsterdam-south-east/service-charges")
  self.assertEqual(found["r1"]["service_cost_min"]["value"],190.79)
  self.assertEqual(found["r2"]["service_cost_max"]["value"],184.36)
 def test_allowance_condition_scope(self):
  rs=[{"id":"r","name":"Standard Studio"}]
  html="<h2>Rental subsidy</h2><p>Depending on income and equity, please check official rules.</p>"
  found,_=read_rooms(html,"domain",rs,"https://www.thisisourdomain.nl/amsterdam-south-east/criteria")
  self.assertEqual(found["r"]["allowance_condition"]["value"],"personal_conditions")
  self.assertNotIn("allowance_claim",found["r"])
if __name__=="__main__":unittest.main()
