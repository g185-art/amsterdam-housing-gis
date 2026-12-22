"""Static room facts only. Never read booking tables, availability or credentials."""
import re
import datetime as dt
from html.parser import HTMLParser

class Text(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True);self.parts=[];self.skip=0
    def handle_starttag(self,tag,attrs):
        if tag in ("script","style","noscript","svg"): self.skip+=1
        if tag in ("p","div","br","li","h1","h2","h3","h4","h5","section","tr","td"): self.parts.append("\n")
        if tag in ("h1","h2","h3","h4"): self.parts.append("§"+tag+" ")
    def handle_endtag(self,tag):
        if tag in ("script","style","noscript","svg") and self.skip:self.skip-=1
        if tag in ("p","div","li","h1","h2","h3","h4","h5","tr","td"):self.parts.append("\n")
    def handle_data(self,data):
        if not self.skip:self.parts.append(data)
    def text(self):return "\n".join(x.strip() for x in "".join(self.parts).splitlines() if x.strip())

def money(s):
    s=s.strip().replace("\u00a0","").replace(" ","")
    if re.fullmatch(r"\d+(?:\.\d{1,2})?",s):return float(s)
    if re.fullmatch(r"\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?",s):return float(s.replace(",",""))
    if re.fullmatch(r"\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?",s):return float(s.replace(".","").replace(",","."))
    if re.fullmatch(r"\d+(?:,\d{1,2})",s):return float(s.replace(",","."))
    return None

def scoped_facts(text,provider):
    text=text.replace("\u00a0"," ").replace("\u202f"," ")
    out={}
    def collect(field,pairs):
        # One malformed or multiple disagreeing observations means no candidate.
        if not pairs or any(v is None for v,_ in pairs):return
        if len({v for v,_ in pairs})==1:
            v,e=pairs[0];out[field]={"value":v,"evidence":e.strip()[:200]}
    price_pattern=(r"(?im)^\s*(?:base rent from|basic rent from|kale huur vanaf)\s*[:\-]?\s*€\s*([\d.,]+)" if provider=="domain" else r"(?im)^\s*(?:from|starting (?:at|from))\s*€\s*([\d.,]+)\s*(?:per month|p/m|pm|/month)\b")
    collect("rent_min",[(money(m.group(1)),m.group(0)) for m in re.finditer(price_pattern,text)])
    # Explicit monthly service-charge labels only. Never add these to advertised rent.
    charges=[]
    if provider=="domain":
        for m in re.finditer(r"(?im)^\s*service charges\s*[:\-]?\s*€\s*([\d.,]+)(?:\s*[-–]\s*€?\s*([\d.,]+))?",text):
            a=money(m.group(1));b=money(m.group(2)) if m.group(2) else a
            if a is not None and b is not None and a<=b:charges.append((a,b,m.group(0)))
        collect("service_cost_min",[(a,e) for a,b,e in charges]);collect("service_cost_max",[(b,e) for a,b,e in charges])
    pairs=[]
    for m in re.finditer(r"(?im)^\s*(?:[-•*]\s*)?(?:(?:size|area|oppervlakte)\s*[:\-]?\s*)?(\d+(?:[.,]\d+)?)\s*(?:[-–—]\s*(\d+(?:[.,]\d+)?))?\s*m(?:²|2)(?![\w])",text):
        a=float(m.group(1).replace(",","."));b=float((m.group(2) or m.group(1)).replace(",","."))
        if 0<a<=b:pairs.append((a,b,m.group(0)))
    collect("size_min_m2",[(a,e) for a,b,e in pairs]);collect("size_max_m2",[(b,e) for a,b,e in pairs])
    # Existing schema has representative and range fields; only exact documented sizes update fixed size.
    collect("size_m2",[(a if a==b else None,e) for a,b,e in pairs])
    collect("capacity",[(int(m.group(2) or m.group(1)),m.group(0)) for m in re.finditer(r"(?im)^\s*(?:[-•*]\s*)?(?:suitable for\s*[:\-]?\s*|allow\s+)(\d+)(?:\s*(?:or|of|[-–])\s*(\d+))?\s*(?:persons?|people|persoon|personen)\b",text)])
    for field,label in [("private_kitchen","kitchen(?:ette)?"),("private_bathroom","bathroom")]:
        collect(field,[(m.group(1).lower()=="private",m.group(0)) for m in re.finditer(r"(?im)^\s*(?:[-•*]\s*)?(private|shared)\s+"+label+r"\s*$",text)])
    collect("furnished",[(m.group(1).lower()!="unfurnished",m.group(0)) for m in re.finditer(r"(?im)^\s*(?:[-•*]\s*)?(?:feature\s*[:\-]?\s*)?(fully furnished|furnished|unfurnished)\s*$",text)])
    # Advertised provider claim is not a determination of an individual's eligibility.
    collect("allowance_claim",[(True,m.group(0)) for m in re.finditer(r"(?im)^\s*(?:[-•*]\s*)?(?:rent allowance\s*\(NL\)|huurtoeslag mogelijk)\s*$",text)])
    return out

def normalized(s):return re.sub(r"[^a-z0-9]+"," ",s.lower().replace("+"," plus ")).strip()

class Tables(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True);self.tables=[];self.table=None;self.row=None;self.cell=None;self.depth=0
    def handle_starttag(self,tag,attrs):
        if tag=="table":
            self.depth+=1
            if self.depth==1:self.table=[]
        if self.depth!=1:return
        if tag=="tr":self.row=[]
        if tag in ("td","th") and self.row is not None:self.cell=[]
    def handle_data(self,data):
        if self.cell is not None:self.cell.append(data)
    def handle_endtag(self,tag):
        if self.depth==1 and tag in ("td","th") and self.cell is not None:
            self.row.append(" ".join("".join(self.cell).split()));self.cell=None
        if self.depth==1 and tag=="tr" and self.row is not None:
            if self.row:self.table.append(self.row)
            self.row=None
        if tag=="table" and self.depth:
            if self.depth==1:self.tables.append(self.table);self.table=None
            self.depth-=1

def parse_studio_table(html,text,rooms,now):
    parser=Tables();parser.feed(html)
    known={normalized(r["name"]):r for r in rooms};out={};new=[]
    heading=text.lower()
    allow_price=True
    for m in re.finditer(r"(?i)prices\s+valid\s+from\s+(\d{2})[-/](\d{2})[-/](\d{4})",text):
        try:
            effective=dt.date(int(m[3]),int(m[2]),int(m[1]))
            if not 0<=(now.date()-effective).days<=365:allow_price=False
        except ValueError:allow_price=False
    for table in parser.tables:
        if not table:continue
        head=" ".join(table[0]).lower()
        if "studio type" not in head or not re.search(r"rental price\s+excl\s+service costs",head):continue
        for line in table[1:]:
            if len(line)<3 or not re.fullmatch(r"\d+[a-zA-Z]?",line[0]):continue
            code=line[0].upper();name="Studio type "+code
            try:size=float(line[1].replace(",","."));assert size>0
            except (ValueError,AssertionError):continue
            fact={x:{"value":size,"evidence":"Studio type "+code+" · "+line[1]+" m²"} for x in ("size_m2","size_min_m2","size_max_m2")}
            prices=re.findall(r"€\s*([\d.,]+)",line[2])
            if allow_price and len(prices) in (1,2):
                lo=money(prices[0]);hi=money(prices[-1])
                if lo and hi and lo<=hi:
                    for k,v in (("rent_min",lo),("rent_max",hi)):fact[k]={"value":v,"evidence":"Studio type "+code+" · "+line[2]+" (excl. service costs)"}
            # Page-wide declaration of room amenities is safe only within this exact published studio table.
            if "your studio is unfurnished" in heading:fact["furnished"]={"value":False,"evidence":"Your studio is unfurnished"}
            if "a private kitchen and bathroom are provided" in heading:
                fact["private_kitchen"]={"value":True,"evidence":"Private kitchen and bathroom provided"}
                fact["private_bathroom"]={"value":True,"evidence":"Private kitchen and bathroom provided"}
            if normalized(name) in known:out[known[normalized(name)]["id"]]=fact
            else:new.append({"name":name,"facts":fact})
    return out,new

def read_rooms(html,provider,rooms,source_url="",now=None):
    p=Text();p.feed(html);txt=p.text()
    if re.search(r"(?i)verify you are human|access denied|too many requests|captcha challenge|just a moment",txt):
        raise ValueError("Access verification or restriction: stop this source")
    if provider=="student-experience" and re.fullmatch(r"https://studentexperience.com/studios-(amstel|ndsm|zuidas)",source_url):
        return parse_studio_table(html,txt,rooms,now or dt.datetime.now(dt.timezone.utc))
    if provider=="domain" and source_url.endswith("/criteria"):
        if len(rooms)!=1:raise ValueError("Criteria requires one reviewed room mapping")
        name=re.split(r"\(monthly income required\)|\|",rooms[0]["name"])[0].strip()
        bits=re.split(r"(?m)^§h[123]\s+(.+)$",txt)
        pairs=[]
        for i in range(1,len(bits),2):
            if normalized(bits[i])!=normalized(name):continue
            for m in re.finditer(r"(?i)starting at\s*€\s*([\d.,]+)\s*per month excluding service charges",bits[i+1]):
                pairs.append(money(m.group(1)))
        if pairs and None not in pairs and len(set(pairs))==1:
            return {rooms[0]["id"]:{"rent_min":{"value":pairs[0],"evidence":"Studio Suite: published starting rent excluding service charges"}}},[]
        return {},[]
    if provider=="domain":
        if len(rooms)!=1:raise ValueError("OurDomain requires exactly one canonical room URL")
        headings=re.findall(r"(?m)^§h[123]\s+(.+)$",txt)
        room=rooms[0]
        # Detailed page headings often omit a furnishing or suitability suffix.
        name=normalized(re.split(r"\(monthly income required\)|\|",room["name"])[0])
        if not any(normalized(h)==name or normalized(h).startswith(name+" ") or name.startswith(normalized(h)+" ") for h in headings if len(normalized(h))>4):
            raise ValueError("Room identity not confirmed")
        return {room["id"]:scoped_facts(txt,provider)},[]
    if provider not in ("xior","student-experience","social-hub","holland2stay","campus"):return {},[]
    blocks=[]
    parts=re.split(r"(?m)^§h"+("[1234]" if provider=="campus" else "[123]")+r"\s+(.+)$",txt)
    for i in range(1,len(parts),2):
        heading=parts[i].strip()
        if re.search(r"(?i)let.s book|select your room|book your room|booking|frequently asked questions",heading):break
        block=parts[i+1]
        facts=scoped_facts(block,provider)
        if provider in ("social-hub","campus"):
            areas=[]
            for m in re.finditer(r"(?i)(\d+(?:[.,]\d+)?)(?:\s*[-–]\s*(\d+(?:[.,]\d+)?))?\s*(?:sqm|m²)",block):
                a=float(m[1].replace(",","."));b=float((m[2] or m[1]).replace(",","."))
                if 0<a<=b:areas.append((a,b,m[0]))
            if len({(a,b) for a,b,_ in areas})==1 and areas:
                a,b,e=areas[0]
                facts.update({k:{"value":v,"evidence":e} for k,v in (("size_min_m2",a),("size_max_m2",b))})
                if a==b:facts["size_m2"]={"value":a,"evidence":e}
            explicit=re.findall(r"(?im)^\s*capacity\s*\n\s*(\d+)\s*$",block)
            sleeps=re.findall(r"(?i)sleeps\s+(\d+)",block)
            if provider=="campus":
                if re.search(r"(?i)single occupancy",block):explicit.append("1")
                if re.search(r"(?i)single or couple occupancy|1\s*[-–]\s*2 occupants",block):explicit.append("2")
            if len(set(explicit+sleeps))==1 and explicit:facts["capacity"]={"value":int(explicit[0]),"evidence":"Capacity "+explicit[0]}
            else:facts.pop("capacity",None)
            if re.search(r"(?i)private bathroom(?: with shower)?",block):facts["private_bathroom"]={"value":True,"evidence":"Private bathroom"}
            if re.search(r"(?i)fully.furnished room|furnished apartments with modern kitchen",block if provider=="campus" else txt):facts["furnished"]={"value":True,"evidence":"Fully furnished room"}
            if provider=="campus" and re.search(r"(?i)private bathroom and kitchen",txt):facts["private_kitchen"]={"value":True,"evidence":"Private bathroom and kitchen"}
            if provider=="social-hub" and re.search(r"(?i)shared kitchen",txt):facts["private_kitchen"]={"value":False,"evidence":"Shared kitchen"}
            # This provider only advertises all-inclusive prices; never treat as basic monthly rent.
            facts.pop("rent_min",None)
        if provider=="holland2stay":
            m=re.search(r"(?im)^\s*(?:[-•*]\s*)?(\d+)\s*(?:[-–]\s*(\d+))?\s*m²\s*$",block)
            if m:
                a=int(m[1]);b=int(m[2] or m[1])
                if 0<a<=b:
                    facts.update({k:{"value":v,"evidence":m[0].strip()} for k,v in (("size_min_m2",a),("size_max_m2",b))})
                    if a==b:facts["size_m2"]={"value":a,"evidence":m[0].strip()}
            facts.pop("rent_min",None)  # brochure ranges only, no unit inventory endpoints

        if facts:blocks.append((heading,facts))
    known={normalized(r["name"]):r for r in rooms}
    out={};discovered=[]
    for heading,facts in blocks:
        r=known.get(normalized(heading))
        if not r:
            if ("rent_min" in facts or provider in ("social-hub","campus","holland2stay")) and ("size_min_m2" in facts or "size_m2" in facts):
                discovered.append({"name":heading,"facts":facts})
            continue
        rid=r["id"]
        if rid in out:
            conflicting={k for k in out[rid] if k in facts and out[rid][k]["value"]!=facts[k]["value"]}
            out[rid]={k:v for k,v in out[rid].items() if k not in conflicting and k in facts}
        else:out[rid]=facts
    return out,discovered
