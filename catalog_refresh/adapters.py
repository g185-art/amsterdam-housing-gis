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
    s=s.strip().replace("\u00a0"," ").replace("\u202f"," ")
    if re.fullmatch(r"\d{1,3}(?: +\d{3})+(?:[.,]\d{1,2})?",s):s=s.replace(" ","")
    elif " " in s:return None
    if re.fullmatch(r"\d+(?:\.\d{1,2})?",s):return float(s)
    if re.fullmatch(r"\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?",s):return float(s.replace(",",""))
    if re.fullmatch(r"\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?",s):return float(s.replace(".","").replace(",","."))
    if re.fullmatch(r"\d+(?:,\d{1,2})",s):return float(s.replace(",","."))
    return None

def price_pairs(text,provider,allow_bare=False):
    # Month label must be explicit: do not treat weekly/daily or truncated numbers as monthly.
    amount=r"([0-9][0-9., ]*)"
    month=r"(?:per month|p/m|pm|/month)\*?"
    if provider=="domain":
        pattern=r"(?im)^ *\b(?:base rent from|basic rent from|kale huur vanaf) *[:\-]?\s*"+(r"€? *" if allow_bare else r"€ *")+amount+r"\s*"+month+r" *$"
    else:
        pattern=r"(?im)^ *\b(?:from|starting (?:at|from))\s*€ *"+amount+r"\s*"+month+r" *$"
    return [(money(m.group(1)),m.group(0)) for m in re.finditer(pattern,text)]

def consistent_merge(out,key,facts,counts):
    # Never let a third card restore evidence contradicted by a prior card.
    counts[key]=counts.get(key,0)+1
    if key not in out:out[key]=dict(facts);return
    out[key]={k:v for k,v in out[key].items() if k in facts and all(v.get(attr)==facts[k].get(attr) for attr in ("value","rent_basis","effective_from"))}

def scoped_facts(text,provider,allow_bare=False):
    text=text.replace("\u00a0"," ").replace("\u202f"," ")
    out={}
    def collect(field,pairs):
        # One malformed or multiple disagreeing observations means no candidate.
        if not pairs or any(v is None for v,_ in pairs):return
        if len({v for v,_ in pairs})==1:
            v,e=pairs[0];out[field]={"value":v,"evidence":e.strip()[:200]}
    collect("rent_min",price_pairs(text,provider,allow_bare))
    if "rent_min" in out and provider in ("domain","xior"):
        out["rent_min"]["rent_basis"]="advertised_starting_price"
    # Explicit monthly service-charge labels only. Never add these to advertised rent.
    charges=[]
    if provider=="domain":
        for m in re.finditer(r"(?im)^ *service charges *[:\-]?\s*€ *([0-9][0-9., ]*)(?: *[-–] *€? *([0-9][0-9., ]*))?\s*(?:p/m|per month|/month) *$",text):
            a=money(m.group(1));b=money(m.group(2)) if m.group(2) else a
            charges.append((a if a is not None and b is not None and a<=b else None,b,m.group(0)))
        collect("service_cost_min",[(a,e) for a,b,e in charges]);collect("service_cost_max",[(b,e) for a,b,e in charges])
    pairs=[]
    for m in re.finditer(r"(?im)^\s*(?:[-•*]\s*)?(?:(?:size|area|oppervlakte)\s*[:\-]?\s*)?(\d+(?:[.,]\d+)?)\s*(?:[-–—]\s*(\d+(?:[.,]\d+)?))?\s*m(?:²|2)(?![\w])",text):
        a=float(m.group(1).replace(",","."));b=float((m.group(2) or m.group(1)).replace(",","."))
        if 0<a<=b:pairs.append((a,b,m.group(0)))
    collect("size_min_m2",[(a,e) for a,b,e in pairs]);collect("size_max_m2",[(b,e) for a,b,e in pairs])
    # Existing schema has representative and range fields; only exact documented sizes update fixed size.
    collect("size_m2",[(a if a==b else None,e) for a,b,e in pairs])
    collect("capacity",[(int(m.group(2) or m.group(1)),m.group(0)) for m in re.finditer(r"(?im)^\s*(?:[-•*]\s*)?(?:suitable for\s*[:\-]?\s*|allow\s+)(\d+)(?:\s*(?:or|of|[-–])\s*(\d+))?\s*(?:persons?|people|persoon|personen)\b",text)])
    family=[(int(m[1])+int(m[2]),m[0]) for m in re.finditer(r"(?im)^\s*(?:suitable for[ :]*\s*)?(?:max(?:imum)?\.?\s*)?(\d+)\s*adults?\s*\+\s*(\d+)\s*child(?:ren)?\b",text)]
    if family:
        old=out.get("capacity");collect("capacity",family+([(old["value"],old["evidence"])] if old else []))
    combined=list(re.finditer(r"(?im)^ *(?:[-•*] *)?(private|shared) +(kitchen(?:ette)? +and +bathroom|bathroom +and +kitchen(?:ette)?) *$",text))
    for field,label in [("private_kitchen","kitchen(?:ette)?"),("private_bathroom","bathroom")]:
        standalone=list(re.finditer(r"(?im)^\s*(?:[-•*]\s*)?(private|shared)\s+"+label+r"\s*$",text))
        collect(field,[(m.group(1).lower()=="private",m.group(0)) for m in standalone+combined])
    collect("furnished",[(m.group(1).lower()!="unfurnished",m.group(0)) for m in re.finditer(r"(?im)^\s*(?:[-•*]\s*)?(?:feature\s*[:\-]?\s*)?(fully furnished|furnished|unfurnished)\s*$",text)])
    if provider=="xior" and re.search(r"(?im)^\s*(?:[-•*]\s*)?self-contained unit(?:\s*\(zelfstandige unit\))?\s*$",text) and re.search(r"(?im)^\s*(?:[-•*]\s*)?full kitchen\s*$",text):
        if not re.search(r"(?i)\b(?:shared|communal)\s+(?:kitchen(?:ette)?|bathroom and kitchen(?:ette)?)\b",text):
            out.setdefault("private_kitchen",{"value":True,"evidence":"Self-contained unit and full kitchen"})
    # Advertised provider claim is not a determination of an individual's eligibility.
    collect("allowance_claim",[(True,m.group(0)) for m in re.finditer(r"(?im)^\s*(?:[-•*]\s*)?(?:rent allowance\s*\(NL\)|huurtoeslag mogelijk)\s*$",text)])
    return out

def explicit_furniture_labels(text):
    return [(m.group(1).lower()!="unfurnished",m[0]) for m in re.finditer(r"(?im)^ *(?:[-•*] *)?(?:feature *[:\-]?\s*)?(fully furnished|furnished|unfurnished) *$",text)]

def domain_room_amenities(text,facts):
    # Only the single confirmed room page before any related rooms/footer.
    # An isolated appliance, generic equipped label, negated or contradictory
    # statement is not confirmation of privacy or furnishing.
    for field,label in (("private_kitchen","kitchen(?:ette)?"),("private_bathroom","bathroom")):
        positive=list(re.finditer(r"(?i)\b(?:your (?:own |private )|en[- ]suite )"+label+r"\b",text))
        positive+=list(re.finditer(r"(?im)^ *(?:[-•*] *)?private +"+label+r" *$",text))
        positive+=list(re.finditer(r"(?i)\bprivate (?:bathroom and kitchen(?:ette)?|kitchen(?:ette)? and bathroom)\b",text))
        positive+=list(re.finditer(r"(?i)\b(?:this|your|our) (?:room|studio|apartment|loft) (?:has|includes|provides|comes with) (?:a |its own )?private "+label+r"\b",text))
        negative=list(re.finditer(r"(?i)\b(?:shared|communal)\s+"+label+r"\b",text))
        negative+=list(re.finditer(r"(?i)\b(?:shared|communal) (?:bathroom and kitchen(?:ette)?|kitchen(?:ette)? and bathroom)\b",text))
        ambiguous=any(re.search(r"(?i)\b(?:no|not|never|without|cannot|doesn.t|isn.t)\b",line) and re.search(r"(?i)\b"+label+r"\b",line) for line in text.splitlines())
        if ambiguous or positive and negative:facts.pop(field,None)
        elif positive or negative:
            candidate=not bool(negative)
            if field in facts and facts[field]["value"]!=candidate:facts.pop(field,None)
            else:facts[field]={"value":candidate,"evidence":(positive or negative)[0][0]}
    matches=list(re.finditer(r"(?i)\b(?:this|your|our) (?:fully furnished|unfurnished|furnished)\s+(?:standard |superior |executive(?: plus)? |\d[- ]bedroom )?(?:studios?|apartments?|lofts?)\b|\b(?:this|your|our) (?:studio|apartment|loft) is (?:fully )?(?:unfurnished|furnished)\b",text))
    values={v for v,_ in explicit_furniture_labels(text)}
    values.update(not bool(re.search(r"(?i)\bunfurnished\b",m[0])) for m in matches)
    if field_value:=facts.get("furnished"):values.add(field_value["value"])
    ambiguous=any(re.search(r"(?i)\b(?:no|not|never|without|cannot|doesn.t|isn.t)\b",line) and re.search(r"(?i)\b(?:unfurnished|furnished)\b",line) for line in text.splitlines())
    if ambiguous or len(values)>1:facts.pop("furnished",None)
    elif matches and len(values)==1:facts["furnished"]={"value":values.pop(),"evidence":matches[0][0][:200]}
    return facts

def explicit_brochure_rent(text):
    # For previously unpriced brochures, accept only unambiguous base or inclusive
    # monthly starting rent labels scoped to this named room. Generic “From €”
    # may be a short-stay or unrelated advertisement and is intentionally discarded.
    result=[]
    labels=(("advertised_starting_price",r"(?:base rent from|basic rent from|kale huur vanaf)"),
            ("advertised_inclusive_starting_price",r"(?:all[- ]inclusive rent from|all[- ]inclusive monthly rent from)"))
    for basis,label in labels:
        for m in re.finditer(r"(?im)^ *"+label+r" *[:\-]?\s*€ *([0-9][0-9., ]*)\s*(?:per month|p/m|pm|/month)\*? *$",text):
            result.append((basis,money(m[1]),m[0]))
    if result and all(x[1] is not None for x in result) and len({(x[0],x[1]) for x in result})==1:
        basis,value,evidence=result[0]
        return {"value":value,"rent_basis":basis,"evidence":evidence.strip()[:200]}
    return None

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
    known={normalized(r["name"]):r for r in rooms};out={};new=[];counts={}
    heading=text.lower()
    effective_dates=[]
    for m in re.finditer(r"(?i)prices\s+(?:valid\s+)?from\s+(\d{2})[-/](\d{2})[-/](\d{4})",text):
        try:effective_dates.append(dt.date(int(m[3]),int(m[2]),int(m[1])))
        except ValueError:effective_dates.append(None)
    allow_price=bool(effective_dates and None not in effective_dates and len(set(effective_dates))==1 and 0<=(now.date()-effective_dates[0]).days<=365)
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
            price_match=re.fullmatch(r" *€ *([0-9][0-9., ]*)(?: *[-–] *€ *([0-9][0-9., ]*))? *",line[2])
            if allow_price and price_match:
                lo=money(price_match[1]);hi=money(price_match[2]) if price_match[2] else lo
                if lo and hi and lo<=hi:
                    for k,v in (("rent_min",lo),("rent_max",hi)):fact[k]={"value":v,"rent_basis":"advertised_rent_excl_service_costs","effective_from":effective_dates[0].isoformat(),"evidence":"Studio type "+code+" · "+line[2]+" (excl. service costs) · Prices from "+effective_dates[0].isoformat()}
            # Page-wide declaration of room amenities is safe only within this exact published studio table.
            if "your studio is unfurnished" in heading:fact["furnished"]={"value":False,"evidence":"Your studio is unfurnished"}
            if "a private kitchen and bathroom are provided" in heading:
                fact["private_kitchen"]={"value":True,"evidence":"Private kitchen and bathroom provided"}
                fact["private_bathroom"]={"value":True,"evidence":"Private kitchen and bathroom provided"}
            if normalized(name) in known:consistent_merge(out,known[normalized(name)]["id"],fact,counts)
            else:new.append({"name":name,"facts":fact})
    return out,new

def minervahaven_cards(text,rooms):
    known={normalized(r["name"]):r for r in rooms}
    out={};counts={}
    lines=text.splitlines()
    # The exact property brochure states all studios have their own kitchen and
    # bathroom before the first named room card. Do not infer privacy from a
    # list of facilities, nor borrow declarations from another property/FAQ.
    first_card=next((i for i,line in enumerate(lines) if normalized(re.sub(r"^§h[1234] *","",line)) in known),len(lines))
    intro="\n".join(lines[:first_card])
    declarations=re.findall(r"(?im)(?:^|[.!?] +)all studios include a private kitchen and bathroom\b[^.!?\n]*",intro)
    common_private=bool(declarations and not any(re.search(r"(?i)\b(?:except|unless|not|without|some)\b",d) for d in declarations) and not re.search(r"(?i)\bnot all studios\b",intro))
    for i,line in enumerate(lines):
        key=normalized(re.sub(r"^§h[1234] *","",line))
        if key not in known:continue
        block=[]
        for nxt in lines[i+1:i+32]:
            n=normalized(re.sub(r"^§h[1234] *","",nxt))
            if n in known or re.match(r"(?i)^(?:§h[123] )|(?:check availability|studio price|terms and conditions|frequently asked questions)$",nxt):break
            block.append(nxt)
        scoped="\n".join(block)
        facts=scoped_facts(scoped,"student-experience")
        # An isolated room label in a FAQ is not a price card. An exact room
        # label, size and the published inclusion marker establish card identity;
        # missing/malformed rent must not prevent confirming its other facts.
        if "size_min_m2" not in facts:continue
        if not re.search(r"(?i)price includes VAT, electricity, water",scoped):continue
        if "rent_min" in facts:facts["rent_min"]["rent_basis"]="advertised_inclusive_starting_price"
        if common_private:
            for field,label in (("private_kitchen","kitchen(?:ette)?"),("private_bathroom","bathroom")):
                # Contradictory explicit card evidence is not a confirmation.
                if re.search(r"(?i)\b(?:shared|communal)\s+(?:"+label+r"|kitchen(?:ette)? and bathroom|bathroom and kitchen(?:ette)?)\b",scoped) or any(re.search(r"(?i)\b(?:no|not|never|without|cannot|doesn.t|isn.t)\b",line) and re.search(r"(?i)\b"+label+r"\b",line) for line in scoped.splitlines()):
                    facts.pop(field,None)
                else:facts.setdefault(field,{"value":True,"evidence":"All studios include a private kitchen and bathroom"})
        consistent_merge(out,known[key]["id"],facts,counts)
    return out,[]

def faq_facts(text,rooms,source_url):
    single=bool(re.search(r"(?i)all student experience studios are designed for single occupation only",text))
    # Exact location-specific negative statement. Do not generalize the provider's conditional
    # long-contract allowance claims to all room types or assert personal eligibility.
    excluded=source_url.endswith("/amsterdam-minervahaven") and bool(re.search(r"(?i)not possible to request housing allowance for Student Experience Amsterdam Minervahaven",text))
    out={}
    for r in rooms:
        facts={}
        if single:facts["capacity"]={"value":1,"evidence":"Provider states all studios are single-occupancy"}
        if excluded:facts["allowance_claim"]={"value":False,"evidence":"Provider states Minervahaven does not support a housing allowance request"}
        elif re.search(r"(?i)standard studio\s*\(>\s*12.month contract\)\s*is eligible for housing allowance",text):
            facts["allowance_condition"]={"value":"standard_long_contract","evidence":"Standard Studio contract longer than 12 months mentioned by provider"}
        if facts:out[r["id"]]=facts
    return out,[]

def heading_parts(text,levels="[123]"):
    return re.split(r"(?m)^§h"+levels+r"\s+(.+)$",text)

def amount_range(raw,allow_bare=False):
    raw=re.sub(r"[\u200b-\u200f\ufeff]","",raw).replace("\u00a0"," ").replace("\u202f"," ").strip()
    symbol=r"€? *" if allow_bare else r"€ *"
    m=re.fullmatch(symbol+r"([0-9][0-9., ]*)(?: *[-–—] *€? *([0-9][0-9., ]*))? *",raw)
    if not m:return None
    a=money(m[1]);b=money(m[2]) if m[2] else a
    return (a,b) if a is not None and b is not None and 0<a<=b else None

def service_table(text,rooms,url):
    text=re.sub(r"[\u200b-\u200f\ufeff]","",text).replace("\u00a0"," ").replace("\u202f"," ")
    out={};counts={}
    # The reviewed table distinguishes furnished vs unfurnished South East Executive Plus.
    if "/amsterdam-south-east/" in url:
        section=None
        parts=re.split(r"(?m)^§h([23])\s+(.+)$",text)
        for i in range(1,len(parts),3):
            level,heading,block=parts[i:i+3]
            if level=="2":
                key=normalized(heading);section=False if "service charges unfurnished" in key else True if "service charges furnished" in key else None
                continue
            if section is None:continue
            candidates=[]
            for r in rooms:
                name=normalized(re.split(r"\(monthly income required\)|\|",r["name"])[0].replace(" - Furnished",""))
                if normalized(heading)==name and r.get("furnished")==section:candidates.append(r)
            if len(candidates)!=1:continue
            # Exact published total labels, including furnished tables that say
            # "Total service costs", not the unfurnished "services charges".
            hits=list(re.finditer(r"(?im)^ *(?:§h[34] *)?total services? (?:charges?|costs?)(?: *\([^\n]*\))? *\n(?:§h[34] *)?([^\n]+)",block))
            values=[amount_range(m[1]) for m in hits]
            m=hits[0] if hits else None
            val=values[0] if values and None not in values and len(set(values))==1 else None
            if val:
                consistent_merge(out,candidates[0]["id"],{k:{"value":v,"evidence":m[0].strip()[:170]} for k,v in zip(("service_cost_min","service_cost_max"),val)},counts)
    else:
        # Diemen uses h2 for type, h3 for labels and numbers. Exact room-name aliases.
        aliases={"superior studio diemen":"1113962","executive studio diemen":"1106316","superior plus studio":"1106317","1 bedroom apartment unfurnished":"1106315","1 bedroom apartment furnished":"1106319","1 bedroom loft":"1106318"}
        parts=heading_parts(text,"[2]")
        for i in range(1,len(parts),2):
            name,block=parts[i],parts[i+1];rid=aliases.get(normalized(name))
            row=next((r for r in rooms if r["id"].endswith(":"+rid)),None) if rid else None
            if not row:continue
            m=re.search(r"(?im)^(?:§h3 *)?service costs *\n(?:§h3 *)?([^\n]+)",block)
            val=amount_range(m[1],True) if m else None
            if val:consistent_merge(out,row["id"],{k:{"value":v,"evidence":m[0].strip()[:170]} for k,v in zip(("service_cost_min","service_cost_max"),val)},counts)
    return out,[]

XIOR_FEES={f"https://www.xiorstudenthousing.eu/netherlands/amsterdam/{slug}-student-accommodation/":f"xior-{slug}" for slug in ("brinktoren","karspeldreef","naritaweg")}

def xior_fee_section(text,url):
    """Provider-declared *building-level* monthly advance, never booking/deposit.
    Report component reconciliation only when all five explicit categories parse.
    """
    if url not in XIOR_FEES:return {}
    clean=lambda line:re.sub(r"[\u200b-\u200f\ufeff]","",line).replace("\u00a0"," ").replace("\u202f"," ").strip()
    original=[clean(line) for line in text.splitlines()]
    lines=[re.sub(r"^§h[1-4] *","",line).strip() for line in original]
    starts=[i for i,line in enumerate(original) if re.fullmatch(r"(?i)§h1 +monthly advance[d]? charges",line)]
    if len(starts)!=1:return {}
    start=starts[0]
    if any(re.search(r"(?i)^(?:let.s book|select your room|book your room|booking|frequently asked questions)",line) for line in lines[:start]):return {}
    component_labels={"utilities":r"utilities|energy|utilities\s*/\s*energy","service":r"service charges?","internet":r"internet(?:\s*(?:&|and)\s*tv)?","laundry":r"laundry","furnishing":r"furnishings?|furniture"}
    def section_boundary(i):
        line=lines[i]
        if re.search(r"(?i)^(?:let.s book|select your room|book your room|booking|frequently asked questions|deposit|security deposit|discover your xior living experience)\b",line):return True
        # This public fee table starts at h1. Stop at the next top-level
        # section (even if renamed), not a later facility/FAQ/booking card.
        # Some fee labels and amounts themselves are headings; retain those.
        if re.match(r"^§h[12]\s+",original[i]):
            return not (re.fullmatch(r"(?i)total(?:\s+per month)?|per month",line) or
                        any(re.fullmatch(pattern,line,re.I) for pattern in component_labels.values()) or
                        amount_range(line,True) is not None or re.fullmatch(r"€?\s*[-–—]",line))
        return False
    limit=min(len(lines),start+70)
    end=next((i for i in range(start+1,limit) if section_boundary(i)),limit)
    block=lines[start+1:end]
    totals=[]
    components={}
    for i,line in enumerate(block):
        total=re.fullmatch(r"(?i)total(?:\s+per month)?",line)
        label=next((k for k,pattern in component_labels.items() if re.fullmatch(pattern,line,re.I)),None)
        if not total and not label:continue
        j=i+1
        if j<len(block) and re.fullmatch(r"(?i)per month",block[j]):j+=1
        val=amount_range(block[j],not total) if j<len(block) else None
        if not total and j<len(block) and re.fullmatch(r"€?\s*[-–—]",block[j]):val=(0.0,0.0)
        if total:totals.append((val,line+" "+(block[j] if j<len(block) else "")))
        else:components.setdefault(label,[]).append(val)
    if len(totals)!=1 or totals[0][0] is None:return {}
    value,evidence=totals[0]
    complete=set(components)==set(component_labels) and all(len(v)==1 and v[0] is not None for v in components.values())
    conflict=None
    if complete:
        sums=tuple(sum(v[0][i] for v in components.values()) for i in (0,1))
        conflict=any(abs(a-b)>0.01 for a,b in zip(sums,value))
    return {k:{"value":v,"evidence":("Monthly advance charges · "+evidence)[:200],"fee_conflict":conflict}
            for k,v in zip(("service_cost_min","service_cost_max"),value)}

def read_building_fees(html,provider,source_url):
    if provider!="xior" or source_url not in XIOR_FEES:return {}
    parser=Text();parser.feed(html)
    return xior_fee_section(parser.text(),source_url)

def domain_criteria(text,rooms,url):
    out={}
    # These reviewed official criteria explicitly state rent subsidy depends on income and equity.
    conditional=bool(re.search(r"(?i)depending on income and equity",text) and re.search(r"(?i)rental subsidy",text))
    for r in rooms:
        f={}
        if conditional:f["allowance_condition"]={"value":"personal_conditions","evidence":"Rental subsidy depends on income and equity"}
        if r.get("rent_source_url")==url:
            bits=heading_parts(text)
            pairs=[]
            name=normalized(re.split(r"\(monthly income required\)|\|",r["name"])[0])
            for i in range(1,len(bits),2):
                if normalized(bits[i])!=name:continue
                for m in re.finditer(r"(?i)starting at\s*€\s*([\d.,]+)\s*per month excluding service charges",bits[i+1]):pairs.append(money(m[1]))
            if pairs and None not in pairs and len(set(pairs))==1:f["rent_min"]={"value":pairs[0],"rent_basis":"advertised_starting_price","evidence":"Published starting rent excluding service charges"}
        if f:out[r["id"]]=f
    return out,[]

def read_rooms(html,provider,rooms,source_url="",now=None):
    p=Text();p.feed(html);txt=p.text()
    if re.search(r"(?i)verify you are human|access denied|too many requests|captcha challenge|just a moment",txt):
        raise ValueError("Access verification or restriction: stop this source")
    if provider=="student-experience" and re.fullmatch(r"https://studentexperience.com/faq/amsterdam-(amstel|ndsm|zuidas|minervahaven)",source_url):
        return faq_facts(txt,rooms,source_url)
    if provider=="student-experience" and source_url=="https://studentexperience.com/student-housing/amsterdam/minervahaven/":
        return minervahaven_cards(txt,rooms)
    if provider=="student-experience" and re.fullmatch(r"https://studentexperience.com/studios-(amstel|ndsm|zuidas)",source_url):
        return parse_studio_table(html,txt,rooms,now or dt.datetime.now(dt.timezone.utc))
    if provider=="domain" and source_url.endswith("/criteria"):
        return domain_criteria(txt,rooms,source_url)
    if provider=="domain" and source_url in ("https://www.thisisourdomain.nl/amsterdam-south-east/service-charges","https://www.thisisourdomain.nl/amsterdam-diemen/apartments-studios"):
        return service_table(txt,rooms,source_url)
    if provider=="domain":
        if len(rooms)!=1:raise ValueError("OurDomain requires exactly one canonical room URL")
        headings=re.findall(r"(?m)^§h[123]\s+(.+)$",txt)
        room=rooms[0]
        name=normalized(re.split(r"\(monthly income required\)|\|",room["name"])[0])
        full_slug=source_url.rsplit("/",1)[-1];slug=full_slug.replace("---short-stay","").replace("-amsterdam","").replace("-diemen","")
        aliases={name,normalized(full_slug),normalized(full_slug.replace("---short-stay","")),normalized(slug),normalized(slug.replace("1-bedroom-furnished-apartment","1-bedroom-apartment-furnished").replace("2-bedroom-2-bathroom-superior","2-bedroom-(2-bathroom)-superior"))}
        aliases.discard("")
        if not any(normalized(h) in aliases for h in headings):
            raise ValueError("Room identity not confirmed")
        if len(re.findall(r"(?im)^ *base rent from *$",txt))>1:
            raise ValueError("Duplicate room-price cards; identity ambiguous")
        room_text=re.split(r"(?im)^§h[1-4] +(?:looking for your future home|follow us|important information|resident portal|other (?:apartments|rooms|studios|properties)|related (?:apartments|rooms|studios|properties)|similar (?:apartments|rooms|studios|properties)|explore (?:other|more)|discover (?:other|more))\b",txt,maxsplit=1)[0]
        facts=scoped_facts(room_text,provider,allow_bare=source_url=="https://www.thisisourdomain.nl/amsterdam-diemen-apartments/superior-studio-diemen")
        return {room["id"]:domain_room_amenities(room_text,facts)},[]
    if provider not in ("xior","student-experience","social-hub","holland2stay","campus"):return {},[]
    blocks=[]
    parts=re.split(r"(?m)^§h"+("[1234]" if provider=="campus" else "[123]")+r"\s+(.+)$",txt)
    for i in range(1,len(parts),2):
        heading=parts[i].strip()
        if re.search(r"(?i)let.s book|select your room|book your room|booking|frequently asked questions",heading):break
        block=parts[i+1]
        facts=scoped_facts(block,provider)
        if provider=="xior" and XIOR_FEES.get(source_url)=="xior-brinktoren":
            if (re.search(r"(?im)^ *kitchenette *$",block) and
                facts.get("private_bathroom",{}).get("value") is True and
                not re.search(r"(?i)\b(?:shared|communal)\s+kitchen(?:ette)?\b",block)):
                facts.setdefault("private_kitchen",{"value":True,"evidence":"Kitchenette in named private room feature list"})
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
            explicit_price=explicit_brochure_rent(block)
            if explicit_price:facts["rent_min"]=explicit_price
        if provider=="holland2stay":
            m=re.search(r"(?im)^\s*(?:[-•*]\s*)?(\d+)\s*(?:[-–]\s*(\d+))?\s*m²\s*$",block)
            if m:
                a=int(m[1]);b=int(m[2] or m[1])
                if 0<a<=b:
                    facts.update({k:{"value":v,"evidence":m[0].strip()} for k,v in (("size_min_m2",a),("size_max_m2",b))})
                    if a==b:facts["size_m2"]={"value":a,"evidence":m[0].strip()}
            facts.pop("rent_min",None)  # no generic prices from brochure or unit inventory endpoints
            explicit_price=explicit_brochure_rent(block)
            if explicit_price:facts["rent_min"]=explicit_price
            if source_url.endswith("/twin") and normalized(heading)=="apartment":
                nums=set(re.findall(r"(?im)^\s*(?:[-•*]\s*)?([234]) bedrooms?\s*$",block))
                if len(nums)==1:facts["_bedrooms"]={"value":int(next(iter(nums))),"evidence":"Exact bedroom label"}

        if facts:blocks.append((heading,facts,block))
    known={normalized(r["name"]):r for r in rooms}
    out={};discovered=[];counts={}
    for heading,facts,block in blocks:
        r=known.get(normalized(heading))
        if provider=="holland2stay" and source_url.endswith("/twin") and normalized(heading)=="apartment":
            # heading block was retained with the room facts below, including bedroom count marker
            count=facts.pop("_bedrooms",{}).get("value")
            r=next((x for x in rooms if x["id"].endswith(f"-{count}-bedrooms")),None) if count else None
        if not r:
            if ("rent_min" in facts or provider in ("social-hub","campus","holland2stay")) and ("size_min_m2" in facts or "size_m2" in facts):
                discovered.append({"name":heading,"facts":facts})
            continue
        rid=r["id"]
        if provider=="xior":
            # Naritaweg publishes furniture configuration in the exact room
            # type heading, not necessarily among its feature bullets.
            m=re.search(r"(?i)\s*/\s*(furnished|unfurnished)\s*$",heading)
            if m:
                value=m[1].lower()=="furnished"
                previous=facts.get("furnished")
                values={v for v,_ in explicit_furniture_labels(block)}
                if previous:values.add(previous["value"])
                if any(v!=value for v in values):facts.pop("furnished",None)
                else:facts["furnished"]={"value":value,"evidence":heading[:200]}
        consistent_merge(out,rid,facts,counts)
    # Brinktoren explicitly links each canonical room to the common fixed fee.
    # A varying or internally conflicting building total cannot establish room fees.
    if provider=="xior" and XIOR_FEES.get(source_url)=="xior-brinktoren":
        fees=xior_fee_section(txt,source_url)
        low=fees.get("service_cost_min",{});high=fees.get("service_cost_max",{})
        if low and low["value"]==high.get("value") and low.get("fee_conflict") is not True:
            for room in rooms:
                if room.get("service_cost_source_url")==source_url and room["id"].startswith("xior-brinktoren:type:"):
                    out.setdefault(room["id"],{}).update({k:{a:v for a,v in c.items() if a!="fee_conflict"} for k,c in fees.items()})
    return out,discovered
