"""Static room facts only. Never read booking tables, availability or credentials."""
import re
from html.parser import HTMLParser

class Text(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True);self.parts=[];self.skip=0
    def handle_starttag(self,tag,attrs):
        if tag in ("script","style","noscript","svg"): self.skip+=1
        if tag in ("p","div","br","li","h1","h2","h3","h4","h5","section","tr","td"): self.parts.append("\n")
        if tag in ("h1","h2","h3"): self.parts.append("§"+tag+" ")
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

def normalized(s):return re.sub(r"[^a-z0-9]+"," ",s.lower()).strip()
def read_rooms(html,provider,rooms):
    p=Text();p.feed(html);txt=p.text()
    if re.search(r"(?i)verify you are human|access denied|too many requests|captcha challenge|just a moment",txt):
        raise ValueError("Access verification or restriction: stop this source")
    if provider=="domain":
        if len(rooms)!=1:raise ValueError("OurDomain requires exactly one canonical room URL")
        headings=re.findall(r"(?m)^§h[123]\s+(.+)$",txt)
        room=rooms[0]
        # Detailed page headings often omit a furnishing or suitability suffix.
        name=normalized(re.split(r"\(monthly income required\)|\|",room["name"])[0])
        if not any(normalized(h)==name or normalized(h).startswith(name+" ") or name.startswith(normalized(h)+" ") for h in headings if len(normalized(h))>4):
            raise ValueError("Room identity not confirmed")
        return {room["id"]:scoped_facts(txt,provider)},[]
    if provider not in ("xior","student-experience"):return {},[]
    blocks=[]
    parts=re.split(r"(?m)^§h[123]\s+(.+)$",txt)
    for i in range(1,len(parts),2):
        heading=parts[i].strip()
        if re.search(r"(?i)let.s book|select your room|book your room|booking",heading):break
        facts=scoped_facts(parts[i+1],provider)
        if facts:blocks.append((heading,facts))
    known={normalized(r["name"]):r for r in rooms}
    out={};discovered=[]
    for heading,facts in blocks:
        r=known.get(normalized(heading))
        if not r:
            if "rent_min" in facts and ("size_min_m2" in facts or "size_m2" in facts):
                discovered.append({"name":heading,"facts":facts})
            continue
        rid=r["id"]
        if rid in out:
            conflicting={k for k in out[rid] if k in facts and out[rid][k]["value"]!=facts[k]["value"]}
            out[rid]={k:v for k,v in out[rid].items() if k not in conflicting and k in facts}
        else:out[rid]=facts
    return out,discovered
