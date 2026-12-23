import datetime as dt, json, unittest, urllib.error, io, tempfile
from email.message import Message
from pathlib import Path
from catalog_refresh.refresh import refresh, sources, CATALOG, refresh_lock
from catalog_refresh.adapters import read_rooms, scoped_facts, read_building_fees
from catalog_refresh.transport import request_allowed, BrowserBrochureError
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
 def test_domain_room_amenity_prose_and_footer_scope(self):
  b=next(b for b in self.catalog["buildings"] if b["id"]=="domain-south-east")
  room=next(r for r in b["room_types"] if r["name"].startswith("Executive Plus Studio - Furnished"))
  u=room["source_url"]
  h="<h1>Executive Plus Studio Furnished</h1><p>This fully furnished studio has an en-suite bathroom and your private kitchen.</p><p>Feature</p><p>Equipped</p><p>Size</p><p>26.5 - 32.7 m²</p><h2>Looking for your future home?</h2><p>Shared kitchen</p><p>Unfurnished apartment</p>"
  # Footer facts must not impact this room. Parse only the confirmed room page.
  found,_=read_rooms(h,"domain",[room],u)
  f=found[room["id"]]
  self.assertTrue(f["private_kitchen"]["value"])
  self.assertTrue(f["private_bathroom"]["value"])
  self.assertTrue(f["furnished"]["value"])
  self.assertEqual((f["size_min_m2"]["value"],f["size_max_m2"]["value"]),(26.5,32.7))
  ambiguous="<h1>Executive Plus Studio Furnished</h1><p>Feature</p><p>Equipped</p><h2>Kitchen</h2><p>Cooktop</p><h2>Bathroom</h2><p>Shower</p>"
  found,_=read_rooms(ambiguous,"domain",[room],u)
  self.assertTrue(all(k not in found[room["id"]] for k in ("private_kitchen","private_bathroom","furnished")))
  clash=h.replace("your private kitchen","your private kitchen and a shared kitchen")
  self.assertNotIn("private_kitchen",read_rooms(clash,"domain",[room],u)[0][room["id"]])
  for page in (
   "<h1>Executive Plus Studio Furnished</h1><p>This room does not have a private kitchen or private bathroom.</p><p>22 m²</p>",
   "<h1>Executive Plus Studio Furnished</h1><p>22 m²</p><h2>Other apartments</h2><h3>Executive Studio</h3><p>Enjoy your own kitchen and your private bathroom in this furnished apartment.</p>",
   "<h1>Executive Plus Studio Furnished</h1><p>Furnished</p><p>Unfurnished</p><p>This furnished apartment.</p>",
   "<h1>Executive Plus Studio Furnished</h1><p>Private kitchen</p><p>Shared kitchen</p><p>Private bathroom</p><p>Shared bathroom</p>"):
   facts=read_rooms(page,"domain",[room],u)[0][room["id"]]
   self.assertTrue(all(k not in facts for k in ("private_kitchen","private_bathroom","furnished")))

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
 def test_minervahaven_all_studio_privacy_scope(self):
  b=next(b for b in self.catalog["buildings"] if b["id"].endswith("minervahaven"))
  url="https://studentexperience.com/student-housing/amsterdam/minervahaven/"
  intro="<h1>Amsterdam Minervahaven</h1><p>All studios include a private kitchen and bathroom and access to shared facilities.</p>"
  cards="".join(f'<h3>Amsterdam Minervahaven</h3><div>{room["name"]}</div><p>20-22 m²</p><p>Furnished</p><p>Price includes VAT, electricity, water.</p><p>From</p><p>€ 1.550,00/Month</p>' for room in b["room_types"])
  for page,want in ((intro+cards,True),(cards+"<h2>FAQ</h2>"+intro,False)):
   facts,_=read_rooms(page,"student-experience",b["room_types"],url)
   self.assertEqual(len(facts),6)
   self.assertEqual(sum("private_kitchen" in f and "private_bathroom" in f for f in facts.values()),6 if want else 0)
   self.assertTrue(all(f["furnished"]["value"] is True for f in facts.values()))
  malformed=intro+cards.replace("€ 1.550,00/Month","Price unavailable",1)
  facts,_=read_rooms(malformed,"student-experience",b["room_types"],url)
  self.assertEqual(len(facts),6)
  self.assertEqual(sum("rent_min" in f for f in facts.values()),5)
  self.assertTrue(all("private_kitchen" in f and "size_min_m2" in f for f in facts.values()))
  negated=intro.replace("All studios","Not all studios")+cards
  facts,_=read_rooms(negated,"student-experience",b["room_types"],url)
  self.assertTrue(all("private_kitchen" not in f and "private_bathroom" not in f for f in facts.values()))
  clash=intro+cards.replace("<p>Furnished</p>","<p>Furnished</p><p>Shared kitchen</p>",1)
  facts,_=read_rooms(clash,"student-experience",b["room_types"],url)
  self.assertEqual(sum("private_kitchen" in f for f in facts.values()),5)
  self.assertEqual(sum("private_bathroom" in f for f in facts.values()),6)
 def test_naritaweg_exact_room_heading_furniture(self):
  b=next(b for b in self.catalog["buildings"] if b["id"]=="xior-naritaweg")
  # Provider's exact slash-separated furnishing variants (not guessed from rent).
  page="".join(f'<h3>{r["name"]}</h3><p>30m²</p><p>Private bathroom</p><p>Full kitchen</p><p>Self-contained unit</p>' for r in b["room_types"])
  facts,_=read_rooms(page,"xior",b["room_types"],b["housing_source_url"])
  self.assertEqual([facts[r["id"]]["furnished"]["value"] for r in b["room_types"]],[r["furnished"] for r in b["room_types"]])
  page=page.replace("Unfurnished</h3><p>30m²</p>","Unfurnished</h3><p>Fully furnished</p><p>30m²</p>")
  facts,_=read_rooms(page,"xior",b["room_types"],b["housing_source_url"])
  self.assertTrue(all("furnished" not in facts[r["id"]] for r in b["room_types"] if not r["furnished"]))
  page=page.replace("<p>Fully furnished</p><p>30m²</p>","<p>Fully furnished</p><p>Unfurnished</p><p>30m²</p>")
  facts,_=read_rooms(page,"xior",b["room_types"],b["housing_source_url"])
  self.assertTrue(all("furnished" not in facts[r["id"]] for r in b["room_types"] if not r["furnished"]))
 def test_combined_privacy_labels_and_brinktoren_room_feature(self):
  for phrase in ("Private bathroom and kitchen","Private kitchen and bathroom","Private bathroom and kitchenette"):
   f=scoped_facts(phrase,"domain")
   self.assertTrue(f["private_kitchen"]["value"])
   self.assertTrue(f["private_bathroom"]["value"])
  f=scoped_facts("Private bathroom and kitchen\nShared kitchen","domain")
  self.assertNotIn("private_kitchen",f)
  self.assertTrue(f["private_bathroom"]["value"])
  b=next(b for b in self.catalog["buildings"] if b["id"]=="xior-brinktoren")
  h="".join(f'<h3>{r["name"]}</h3><p>40m²</p><h4>Features</h4><ul><li>Kitchenette</li><li>Private bathroom</li></ul>' for r in b["room_types"])
  f,_=read_rooms(h,"xior",b["room_types"],b["housing_source_url"])
  self.assertEqual(sum(v.get("private_kitchen",{}).get("value") is True for v in f.values()),5)
  f,_=read_rooms(h.replace("<li>Kitchenette</li>","<li>Kitchenette</li><li>Shared kitchen</li>"),"xior",b["room_types"],b["housing_source_url"])
  self.assertTrue(all(v.get("private_kitchen",{}).get("value") is not True for v in f.values()))
 def test_real_archived_amenity_dom_replay(self):
  # Existing repository archive: genuine 2026-09-24 public DOM, not live.
  archive=Path(__file__).parents[1]/"data/raw/live-audit-2026-09-24"
  targets={"se-minervahaven":"se-property-dom.html","xior-karspeldreef":"xior-karspeldreef-dom.html","xior-naritaweg":"xior-naritaweg-dom.html"}
  for b in self.catalog["buildings"]:
   if b["id"] not in targets:continue
   u=b["room_types"][0]["source_url"]
   found,_=read_rooms((archive/targets[b["id"]]).read_text(),b["provider"],b["room_types"],u,dt.datetime(2026,9,24,tzinfo=dt.timezone.utc))
   self.assertEqual(len(found),len(b["room_types"]),b["id"])
   for room in b["room_types"]:
    for field in ("private_kitchen","private_bathroom","furnished","size_min_m2","size_max_m2"):
     self.assertEqual(found[room["id"]][field]["value"],room[field],(room["id"],field))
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
 def test_transient_timeout_retry_and_last_fact_preserved(self):
  state={};self.policy["sources"][self.url]["minimum_interval_minutes"]=360
  calls=[]
  def read(url):calls.append(url);return self.html
  for hour in (0,6):refresh(self.catalog,self.policy,state,self.now+dt.timedelta(hours=hour),read)
  def timeout(url):raise TimeoutError("fixture")
  r,p=refresh(self.catalog,self.policy,state,self.now+dt.timedelta(hours=12),timeout)
  self.assertEqual(r["sources"][self.url],"retry_scheduled: timeout")
  self.assertEqual(next(x["value"] for x in p["facts"] if x["field"]=="rent_min"),520.2)
  self.assertFalse(state["attempts"][self.url].get("paused",False))
  r,p=refresh(self.catalog,self.policy,state,self.now+dt.timedelta(hours=13),lambda _:self.fail("too early"))
  self.assertEqual(r["sources"][self.url],"retry_wait")
  new=lambda _:self.html.replace("520.20","530.20")
  r,p=refresh(self.catalog,self.policy,state,self.now+dt.timedelta(hours=18),new)
  self.assertIn(r["sources"][self.url],("parsed","parsed_partial"))
  self.assertEqual(next(x["value"] for x in p["facts"] if x["field"]=="rent_min"),520.2)
  _,p=refresh(self.catalog,self.policy,state,self.now+dt.timedelta(hours=24),new)
  self.assertEqual(next(x["value"] for x in p["facts"] if x["field"]=="rent_min"),530.2)
 def test_http_backoff_and_explicit_blocks_pause(self):
  def error(status,body=b"",retry_after=None):
   headers=Message()
   if retry_after:headers["Retry-After"]=str(retry_after)
   def read(_):raise urllib.error.HTTPError(self.url,status,"fixture",headers,io.BytesIO(body))
   return read
  s={}
  r,_=refresh(self.catalog,self.policy,s,self.now,error(503,retry_after=36000))
  self.assertEqual(r["sources"][self.url],"retry_scheduled: http_503")
  r,_=refresh(self.catalog,self.policy,s,self.now+dt.timedelta(hours=6),lambda _:self.fail("Retry-After"))
  self.assertEqual(r["sources"][self.url],"retry_wait")
  r,_=refresh(self.catalog,self.policy,s,self.now+dt.timedelta(hours=10),error(502))
  self.assertEqual(r["sources"][self.url],"retry_scheduled: http_502")
  self.assertEqual(s["attempts"][self.url]["retry_at"],"2026-12-22T22:00:00Z")
  for status,body in [(403,b""),(429,b""),(503,b"verify you are human")]:
   s={};r,_=refresh(self.catalog,self.policy,s,self.now,error(status,body))
   self.assertTrue(s["attempts"][self.url]["paused"])
   self.assertTrue(r["sources"][self.url].startswith("paused:"))
 def test_browser_network_error_retries_but_verification_does_not(self):
  for transient,reason in [(True,"browser_timeout_or_network"),(False,"visible_verification")]:
   def broken(_):raise BrowserBrochureError(reason,transient)
   s={};r,_=refresh(self.catalog,self.policy,s,self.now,broken)
   self.assertEqual(r["sources"][self.url],("retry_scheduled: " if transient else "paused: ")+reason)
 def test_historical_range_promotion_matches_date_and_values(self):
  u="https://studentexperience.com/studios-ndsm"
  r=dict(next(r for b in self.catalog["buildings"] if b["id"]=="se-ndsm" for r in b["room_types"] if r["name"]=="Studio type 1"))
  c={"buildings":[{"id":"se-ndsm","provider":"student-experience","room_types":[r]}]}
  policy={"sources":{u:{**self.policy["sources"][self.url],"publish_fields":["rent_min","rent_max"]}}}
  def html(date,maximum=940):
   return f"<table><tr><th>Studio type</th><th>m²</th><th>Rental price excl service costs</th></tr><tr><td>1</td><td>23,9</td><td>€ 900 - € {maximum}</td></tr></table><p>Prices from {date}</p>"
  s={}
  for h,date in ((0,"01-07-2026"),(1,"01-08-2026")):
   _,p=refresh(c,policy,s,self.now+dt.timedelta(hours=h),lambda _:html(date))
   self.assertFalse(p["facts"])
  _,p=refresh(c,policy,s,self.now+dt.timedelta(hours=2),lambda _:html("01-08-2026"))
  self.assertEqual({x["field"]:x["value"] for x in p["facts"]},{"rent_min":900,"rent_max":940})
  self.assertTrue(all(x["rent_basis"]=="advertised_rent_excl_service_costs" and x["effective_from"]=="2026-08-01" for x in p["facts"]))
  _,p=refresh(c,policy,s,self.now+dt.timedelta(hours=3),lambda _:html("01-08-2026",960))
  self.assertEqual({x["field"]:x["value"] for x in p["facts"]},{"rent_min":900,"rent_max":940})
  _,p=refresh(c,policy,s,self.now+dt.timedelta(hours=4),lambda _:html("01-08-2026",960))
  self.assertEqual({x["field"]:x["value"] for x in p["facts"]},{"rent_min":900,"rent_max":960})
  # Historical date is non-authoritative even in a valid 365-day window.
  r["historical_rent_effective_from"]="2026-08-01"
  s={}
  for h in (0,1):_,p=refresh(c,policy,s,self.now+dt.timedelta(hours=h),lambda _:html("01-08-2026"))
  self.assertFalse(p["facts"])
 def test_unknown_monthly_rent_requires_explicit_basis(self):
  u="https://www.canvas-world.com/en/locations/netherlands/amsterdam/diemen"
  room={"id":"r","name":"1-Person Studio","source_url":u}
  html="<h4>1-PERSON STUDIO</h4><p>26-39 sqm</p><p>{}</p>"
  found,_=read_rooms(html.format("From € 990 per month"),"campus",[room],u)
  self.assertNotIn("rent_min",found["r"])
  c={"buildings":[{"id":"campus-diemen","provider":"campus","room_types":[room]}]}
  policy={"sources":{u:{**self.policy["sources"][self.url],"publish_fields":["rent_min"]}}}
  s={}
  for h in (0,1):_,p=refresh(c,policy,s,self.now+dt.timedelta(hours=h),lambda _:html.format("All-inclusive rent from € 990 per month"))
  self.assertEqual(p["facts"][0]["rent_basis"],"advertised_inclusive_starting_price")
  self.assertEqual(p["facts"][0]["value"],990)
 def test_discovery_queue_requires_repeat_and_no_public_unknown_id(self):
  u="https://www.xiorstudenthousing.eu/test"
  room={"id":"r","name":"Comfy","source_url":u}
  c={"buildings":[{"id":"xior-test","provider":"xior","room_types":[room]}]}
  policy={"sources":{u:{**self.policy["sources"][self.url],"publish_fields":["size_min_m2","rent_min"]}}}
  known="<h3>Comfy</h3><p>30m²</p><p>From € 900 per month</p>"
  new="<h3>New Studio</h3><p>40m²</p><p>From € 1200 per month</p>"
  s={}
  r,p=refresh(c,policy,s,self.now,lambda _:known+new)
  self.assertEqual(r["review_queue"][0]["status"],"needs_second_observation")
  candidate=r["review_queue"][0]["candidate_id"]
  r,p=refresh(c,policy,s,self.now+dt.timedelta(hours=1),lambda _:known+new)
  self.assertEqual(r["review_queue"][0]["status"],"ready_for_review")
  self.assertEqual(r["review_queue"][0]["candidate_id"],candidate)
  self.assertTrue(all(f["room_id"]=="r" for f in p["facts"]))
  r,p=refresh(c,policy,s,self.now+dt.timedelta(hours=2),lambda _:known+new+new)
  self.assertEqual(r["review_queue"][0]["status"],"missing_or_ambiguous")
  r,p=refresh(c,policy,s,self.now+dt.timedelta(hours=3),lambda _:known+new)
  self.assertEqual(r["review_queue"][0]["status"],"needs_second_observation")
 def test_stale_lock_file_is_safe_but_live_lock_prevents_concurrent_run(self):
  with tempfile.TemporaryDirectory() as d:
   lock=Path(d)/"stale.lock";lock.touch()
   with refresh_lock(lock):
    with self.assertRaises(SystemExit):
     with refresh_lock(lock):self.fail("concurrent run")
   with refresh_lock(lock):pass
 def test_simulated_72_hour_six_hour_cycle_keeps_verified_price(self):
  state={};self.policy["sources"][self.url]["minimum_interval_minutes"]=360
  expected={0:None,6:520.2,12:520.2,18:520.2,24:530.2,30:530.2,36:530.2,42:540.2,48:540.2,54:540.2,60:540.2,66:540.2,72:540.2}
  for hour,want in expected.items():
   def read(_):
    if hour==12:raise TimeoutError("fixture only")
    if hour==48:raise urllib.error.HTTPError(self.url,403,"fixture, explicit denial",Message(),io.BytesIO(b""))
    if hour>48:self.fail("access denial must remain paused")
    amount="520.20" if hour<18 else "530.20" if hour<36 else "540.20"
    return self.html.replace("520.20",amount)
   report,snapshot=refresh(self.catalog,self.policy,state,self.now+dt.timedelta(hours=hour),read)
   actual=next((f["value"] for f in snapshot["facts"] if f["field"]=="rent_min"),None)
   self.assertEqual(actual,want,hour)
   if hour>48:self.assertEqual(report["sources"][self.url],"paused")
 def test_south_east_all_ten_published_fee_rows(self):
  b=next(b for b in self.catalog["buildings"] if b["id"]=="domain-south-east")
  u="https://www.thisisourdomain.nl/amsterdam-south-east/service-charges"
  h=(Path(__file__).parent/"fixtures/ourdomain-south-east-monthly-charges.html").read_text()
  f,_=read_rooms(h,"domain",b["room_types"],u)
  self.assertEqual(len(f),10)
  for room in b["room_types"]:
   self.assertEqual([f[room["id"]][k]["value"] for k in ("service_cost_min","service_cost_max")],[room[k] for k in ("service_cost_min","service_cost_max")])
  # Conflicting duplicated total is not a usable observation.
  bad=h.replace("€ 173.62 – € 173.83","€ 173.62 – € 173.83</p><p>Total service costs (finishing & furniture + recoverable service costs)</p><p>€ 999")
  bad_f,_=read_rooms(bad,"domain",b["room_types"],u)
  self.assertNotIn(self.rid,bad_f)
 def test_xior_fee_source_scope_and_component_conflict(self):
  fixtures=Path(__file__).parent/"fixtures"
  for slug,expected,conflict,n_rooms in [("brinktoren",(283,283),False,5),("karspeldreef",(310,330),True,0),("naritaweg",(235.5,257),False,0)]:
   b=next(b for b in self.catalog["buildings"] if b["id"]=="xior-"+slug)
   h=(fixtures/f"xior-monthly-charges-{slug}.html").read_text();u=b["housing_source_url"]
   facts=read_building_fees(h,"xior",u)
   self.assertEqual(tuple(facts[k]["value"] for k in ("service_cost_min","service_cost_max")),expected)
   self.assertTrue(all(x["fee_conflict"] is conflict for x in facts.values()))
   rooms,_=read_rooms(h,"xior",b["room_types"],u)
   self.assertEqual(sum("service_cost_min" in r for r in rooms.values()),n_rooms)
   self.assertEqual(read_building_fees(h,"xior","https://www.xiorstudenthousing.eu/booking/"),{})
  h="<h1>Monthly advance charges</h1><p>Deposit</p><p>TOTAL</p><p>€ 500</p>"
  self.assertEqual(read_building_fees(h,"xior",u),{})
  h="<h2>Booking</h2><h1>Monthly advance charges</h1><p>TOTAL</p><p>€ 500</p>"
  self.assertEqual(read_building_fees(h,"xior",u),{})
  h="<h1>Monthly advance charges</h1><p>TOTAL</p><p>€ 500</p><p>TOTAL</p><p>€ 600</p>"
  self.assertEqual(read_building_fees(h,"xior",u),{})
 def test_xior_full_page_fee_boundary_and_conflict(self):
  b=next(b for b in self.catalog["buildings"] if b["id"]=="xior-karspeldreef")
  u=b["housing_source_url"]
  h=(Path(__file__).parent/"fixtures/xior-karspeldreef-full-page.html").read_text()
  fields=("service_cost_min","service_cost_max")
  for page in (h,h.replace("<h2>Discover your Xior living experience</h2>","<h2>Residence facilities</h2>"),h.replace("<h2>Discover your Xior living experience</h2>","<div>Discover your Xior living experience</div>")):
   facts=read_building_fees(page,"xior",u)
   self.assertEqual(tuple(facts[k]["value"] for k in fields),(310,330))
   self.assertTrue(all(facts[k]["fee_conflict"] is True for k in fields))
  # If the fee section itself omits laundry, a facility with a nearby
  # euro amount must not be allowed to supply the missing component.
  missing=h.replace("<div>Laundry</div><div>€ 12.50</div>","").replace("<h4>Laundry</h4>","<h4>Laundry</h4><p>€ 12.50</p>",1)
  self.assertIsNone(read_building_fees(missing,"xior",u)["service_cost_min"]["fee_conflict"])
  # Preserve ambiguity checks *within* the actual fee section.
  duplicate=h.replace("<div>TOTAL Per month</div>","<div>TOTAL Per month</div><div>€ 210</div><div>TOTAL Per month</div>",1)
  self.assertEqual(read_building_fees(duplicate,"xior",u),{})
  state={};policy={"sources":{u:{**self.policy["sources"][self.url],"publish_fields":list(fields),"minimum_interval_minutes":360}}}
  refresh({"buildings":[b]},policy,state,self.now,lambda _:h)
  _,snapshot=refresh({"buildings":[b]},policy,state,self.now+dt.timedelta(hours=6),lambda _:h)
  self.assertEqual(len(snapshot["facts"]),2)
  self.assertTrue(all(f["scope"]=="building" and f["fee_conflict"] is True for f in snapshot["facts"]))
 def test_six_hour_fee_pair_and_building_range_retires_old_room_fees(self):
  b=next(b for b in self.catalog["buildings"] if b["id"]=="xior-brinktoren")
  u=b["housing_source_url"];h=(Path(__file__).parent/"fixtures/xior-monthly-charges-brinktoren.html").read_text()
  c={"buildings":[b]};rule={**self.policy["sources"][self.url],"publish_fields":["service_cost_min","service_cost_max"],"minimum_interval_minutes":360}
  policy={"sources":{u:rule}};state={}
  def observe(hour,html=h):return refresh(c,policy,state,self.now+dt.timedelta(hours=hour),lambda _:html)
  r,p=observe(0);self.assertFalse(p["facts"])
  r,p=observe(1);self.assertEqual(r["sources"][u],"not_due")
  r,p=observe(6);self.assertEqual(len(p["facts"]),12)
  self.assertEqual({f["value"] for f in p["facts"]},{283})
  self.assertEqual(len([f for f in p["facts"] if f.get("scope")=="building" and f["room_id"] is None]),2)
  # Same range minimum / different maximum cannot confirm one half independently.
  change=h.replace("€ 283","€ 283 – 303").replace("€ 83","€ 83 – 103")
  r,p=observe(12,change);self.assertEqual({f["value"] for f in p["facts"]},{283});self.assertEqual(len(p["facts"]),12)
  different=change.replace("303","313").replace("103","113")
  r,p=observe(18,different);self.assertEqual(len(p["facts"]),12);self.assertEqual({f["value"] for f in p["facts"]},{283})
  r,p=observe(24,different);self.assertEqual({f["value"] for f in p["facts"]},{283,313})
  self.assertEqual(len(p["facts"]),2);self.assertTrue(all(f.get("scope")=="building" for f in p["facts"]))
  # Source permission for only one bound cannot publish a half range.
  rule["publish_fields"]=["service_cost_min"]
  r,p=observe(30,different);self.assertFalse(p["facts"])
 def test_fee_diagnostics_count_consecutive_misses_and_recovery(self):
  b=next(b for b in self.catalog["buildings"] if b["id"]=="domain-south-east")
  u="https://www.thisisourdomain.nl/amsterdam-south-east/service-charges"
  full=(Path(__file__).parent/"fixtures/ourdomain-south-east-monthly-charges.html").read_text()
  one=full.replace("€ 173.62 – € 173.83","Call for details")
  c={"buildings":[b]};rule={**self.policy["sources"][self.url],"publish_fields":["service_cost_min","service_cost_max"]}
  state={};policy={"sources":{u:rule}}
  r,p=refresh(c,policy,state,self.now,lambda _:full)
  self.assertEqual(r["sources"][u],"parsed")
  self.assertEqual(r["field_diagnostics"][u]["_summary"]["by_field"]["service_cost_min"]["recognized"],10)
  for hour in (1,2):r,p=refresh(c,policy,state,self.now+dt.timedelta(hours=hour),lambda _:one)
  d=r["field_diagnostics"][u]
  self.assertEqual(r["sources"][u],"parsed_partial")
  self.assertEqual(d[self.rid]["consecutive_misses"]["service_cost_max"],2)
  self.assertEqual(d["_summary"]["by_field"]["service_cost_min"]["missing"],1)
  r,p=refresh(c,policy,state,self.now+dt.timedelta(hours=3),lambda _:full)
  self.assertEqual(r["field_diagnostics"][u][self.rid]["consecutive_misses"]["service_cost_max"],0)
if __name__=="__main__":unittest.main()
