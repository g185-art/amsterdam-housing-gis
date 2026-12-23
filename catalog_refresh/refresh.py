#!/usr/bin/env python3
"""Opt-in source-approved catalog refresh; no live inventory, logins or public writes by default."""
import argparse, datetime as dt, email.utils, hashlib, json, os, re, tempfile, urllib.request, urllib.error, socket
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import urlparse
from .adapters import read_rooms, read_building_fees, normalized, XIOR_FEES
from .transport import render_public_brochure, BrowserBrochureError
ROOT=Path(__file__).resolve().parents[1]
CATALOG=ROOT/"data/processed/student_housing_buildings.json"
STATE=ROOT/"work/catalog-refresh"
FIELDS={"rent_min","rent_max","size_m2","size_min_m2","size_max_m2","capacity","private_kitchen","private_bathroom","furnished","allowance_claim","allowance_condition","service_cost_min","service_cost_max"}
RENT_FIELDS={"rent_min","rent_max"}
FEE_FIELDS={"service_cost_min","service_cost_max"}
RENT_BASES={"advertised_starting_price","advertised_rent_excl_service_costs","advertised_inclusive_starting_price"}
HOSTS={"domain":{"www.thisisourdomain.nl"},"xior":{"www.xiorstudenthousing.eu"},"student-experience":{"studentexperience.com"},"social-hub":{"www.thesocialhub.co"},"holland2stay":{"codomo.eu"},"campus":{"www.canvas-world.com"}}
def iso(t):return t.astimezone(dt.timezone.utc).isoformat().replace("+00:00","Z")
def parse(t):return dt.datetime.fromisoformat(t.replace("Z","+00:00"))
def load(p,default=None):
    return json.loads(p.read_text()) if p.exists() else default
def write(p,data):
    p.parent.mkdir(parents=True,exist_ok=True)
    fd,tmp=tempfile.mkstemp(dir=p.parent)
    try:
        with os.fdopen(fd,"w") as f:json.dump(data,f,indent=2,ensure_ascii=False,allow_nan=False);f.write("\n")
        os.replace(tmp,p)
    finally:
        if os.path.exists(tmp):os.unlink(tmp)
def sources(catalog):
    groups={}
    for b in catalog["buildings"]:
        for r in b.get("room_types") or []:
            u=r.get("source_url");p=urlparse(u or "")
            if p.hostname not in HOSTS.get(b["provider"],set()) or p.scheme!="https" or p.username or p.password or p.query or p.fragment:continue
            groups.setdefault(u,{"provider":b["provider"],"building_id":b["id"],"rooms":[]})["rooms"].append(r)
            for alt in set(r.get(k) for k in ("rent_source_url","capacity_source_url","allowance_source_url","service_cost_source_url")):
                if alt and alt!=u:
                    ap=urlparse(alt)
                    if ap.scheme=="https" and ap.hostname in HOSTS.get(b["provider"],set()) and not ap.query and not ap.fragment and not ap.username and not ap.password:
                        groups.setdefault(alt,{"provider":b["provider"],"building_id":b["id"],"rooms":[]})["rooms"].append(r)
        # Explicit public brochure for discovery, not inventory; no stable ID invented.
        if b["provider"] in ("xior","social-hub","campus") and not b.get("room_types"):
            u=b.get("housing_source_url") or b.get("official_url")
            if u:
                p=urlparse(u)
                if p.hostname in HOSTS[b["provider"]] and p.scheme=="https" and not (p.username or p.password or p.query or p.fragment):groups.setdefault(u,{"provider":b["provider"],"building_id":b["id"],"rooms":[]})
        housing=b.get("housing_source_url")
        if b.get("provider")=="xior" and XIOR_FEES.get(housing)==b["id"]:
            group=groups.setdefault(housing,{"provider":"xior","building_id":b["id"],"rooms":[]})
            if group["building_id"]==b["id"]:group["building_fees"]=True
    return groups
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None
def fetch(url):
    request=urllib.request.Request(url,headers={"User-Agent":"AHI-Catalog-Facts/0.1 (approved public brochure refresh)","Accept":"text/html"})
    with urllib.request.build_opener(NoRedirect()).open(request,timeout=15) as f:
        if f.headers.get_content_type()!="text/html":raise ValueError("Expected public HTML")
        body=f.read(2_000_001)
        if len(body)>2_000_000:raise ValueError("Response too large")
        return body.decode(f.headers.get_content_charset() or "utf-8",errors="replace")
def rule_valid(rule):
    return (rule.get("automatic_access") is True and bool(rule.get("access_evidence")) and
            type(rule.get("minimum_interval_minutes")) is int and rule["minimum_interval_minutes"]>=60 and
            rule.get("transport","http") in ("http","browser") and (rule.get("transport")!="browser" or isinstance(rule.get("ready_selector"),str) and bool(rule["ready_selector"].strip())) and
            isinstance(rule.get("publish_fields",[]),list) and set(rule.get("publish_fields",[]))<=FIELDS and
            (not rule.get("publish_fields") or rule.get("public_republication") is True and bool(rule.get("publication_evidence"))))
def valid(field,value):
    if field=="allowance_condition":return value in ("personal_conditions","standard_long_contract")
    if field in {"private_kitchen","private_bathroom","furnished","allowance_claim"}:return type(value) is bool
    return type(value) in (int,float) and 0<value<(100 if field=="capacity" else 100000) and (field!="capacity" or value==int(value))
def expected_source(room,field):
    key="rent_source_url" if field in ("rent_min","rent_max") else "capacity_source_url" if field=="capacity" else "allowance_source_url" if field in ("allowance_claim","allowance_condition") else "service_cost_source_url" if field in ("service_cost_min","service_cost_max") else None
    return room.get(key) or room.get("source_url")

def candidate_rent(room,field,c,checked,now):
    basis=c.get("rent_basis")
    if basis not in RENT_BASES or room.get("rent_basis") not in (None,basis):return False
    if field=="rent_max" and basis!="advertised_rent_excl_service_costs":return False
    effective=c.get("effective_from")
    if effective is not None:
        try:
            date=dt.date.fromisoformat(effective)
            if date.isoformat()!=effective or not 0<=(checked.date()-date).days<=365 or not 0<=(now.date()-date).days<=365:return False
        except (ValueError,TypeError):return False
    historical=room.get("historical_rent_effective_from")
    if room.get("historical_rent_min") is not None and room.get("rent_min") is None:
        if not effective or not historical or basis!="advertised_rent_excl_service_costs" or effective<=historical:return False
    return True

def classify_failure(exc,now):
    """Ordinary failures may retry; protection, ambiguous identity and parser drift pause."""
    if isinstance(exc,urllib.error.HTTPError):
        status=exc.code
        if status>=500:
            # Some anti-bot providers return 503 with a challenge. Do not retry those.
            try:body=exc.read(4096)
            except Exception:body=b""
            if re.search(rb"(?i)verify you are human|access denied|captcha challenge|too many requests|just a moment",body):return "visible_verification",False,None
        retry_after=None
        if exc.headers:
            value=exc.headers.get("Retry-After")
            if value:
                try:retry_after=now+dt.timedelta(seconds=int(value))
                except (ValueError,OverflowError):
                    try:retry_after=email.utils.parsedate_to_datetime(value).astimezone(dt.timezone.utc)
                    except (ValueError,TypeError,OverflowError):pass
        return "http_"+str(status),status in (408,500,502,503,504),retry_after
    if isinstance(exc,BrowserBrochureError):return exc.reason,exc.transient,None
    if isinstance(exc,(TimeoutError,socket.timeout)):return "timeout",True,None
    if isinstance(exc,urllib.error.URLError):return "network_or_dns",True,None
    detail=str(exc).lower()
    if "verification" in detail or "restriction" in detail:return "visible_verification",False,None
    if "browser brochure" in detail or "browser renderer" in detail:return "render_or_browser_failure",False,None
    if "identity" in detail or "duplicate" in detail:return "ambiguous_room_identity",False,None
    return "read_or_parse_error",False,None

def track_discoveries(state,url,group,new,now):
    """Repeat exact room identity and compatible documented fields; review queue is private."""
    entries={}
    for row in new:
        name=str(row.get("name","")).strip()
        ident=normalized(name)
        if not ident or len(name)>200:continue
        candidate={k:v for k,v in row.get("facts",{}).items() if k in FIELDS and valid(k,v.get("value"))}
        if not candidate:continue
        # Duplicate headings are unsafe even if formatted the same: require canonical review.
        if ident in entries:entries[ident]=None
        else:entries[ident]=(name,candidate)
    for key,previous in list(state.items()):
        if previous.get("source")==url and entries.get(previous.get("normalized_name")) is None:
            previous["count"]=0
            previous["status"]="missing_or_ambiguous"
    for ident,item in entries.items():
        if item is None:continue
        name,facts=item
        key=hashlib.sha256((group["building_id"]+"|"+url+"|"+ident).encode()).hexdigest()[:24]
        previous=state.get(key,{})
        prior_values={k:tuple(v.get(a) for a in ("value","rent_basis","effective_from")) for k,v in previous.get("facts",{}).items()}
        values={k:tuple(v.get(a) for a in ("value","rent_basis","effective_from")) for k,v in facts.items()}
        count=previous.get("count",0)+1 if prior_values==values else 1
        state[key]={"candidate_id":key,"building_id":group["building_id"],"source":url,"name":name,"normalized_name":ident,
                    "facts":facts,"first_seen":previous.get("first_seen",iso(now)),"checked_at":iso(now),"count":count,
                    "status":"ready_for_review" if count>=2 else "needs_second_observation"}

@contextmanager
def refresh_lock(path):
    """Kernel-owned lock releases after normal exit or crash, even if the file remains."""
    fd=os.open(path,os.O_CREAT|os.O_RDWR,0o600)
    try:
        if os.name=="nt":
            import msvcrt
            if not os.fstat(fd).st_size:os.write(fd,b"0")
            os.lseek(fd,0,os.SEEK_SET)
            try:msvcrt.locking(fd,msvcrt.LK_NBLCK,1)
            except OSError:raise SystemExit("Refresh lock exists; another process is running. No concurrent fetch.")
        else:
            import fcntl
            try:fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
            except BlockingIOError:raise SystemExit("Refresh lock exists; another process is running. No concurrent fetch.")
        yield
    finally:os.close(fd)

def expected_room_fields(room,url):
    # Known facts are expected to be reconfirmed at their canonical source; explicit
    # fee/allowance sources also declare scope even when the current value is absent.
    expected=set()
    for field in FIELDS:
        if expected_source(room,field)!=url:continue
        if room.get(field) is not None or field in FEE_FIELDS and room.get("service_cost_source_url")==url:
            expected.add(field)
        elif field in RENT_FIELDS and room.get("historical_"+field) is not None:expected.add(field)
        elif field=="capacity" and room.get("capacity_source_url")==url and not room.get("capacity_conflict"):expected.add(field)
    return expected

def field_diagnostics(group,found,building_facts,url,misses,now):
    diagnostic={};summary={};all_expected=0;all_recognized=0
    scoped=[(r["id"],expected_room_fields(r,url),{k for k,v in found.get(r["id"],{}).items() if k in FIELDS and valid(k,v.get("value")) and expected_source(r,k)==url},r["id"] in found) for r in group["rooms"]]
    if group.get("building_fees"):
        scoped.append(("building:"+group["building_id"],FEE_FIELDS,set(building_facts),bool(building_facts)))
    for ident,expected,actual,matched in scoped:
        missing=expected-actual;streaks={}
        for field in sorted(expected):
            key=url+"|"+ident+"|"+field
            count=misses.get(key,0)+1 if field in missing else 0
            misses[key]=count;streaks[field]=count
            tally=summary.setdefault(field,{"expected":0,"recognized":0,"missing":0,"max_consecutive_misses":0})
            tally["expected"]+=1;tally["recognized"]+=int(field in actual);tally["missing"]+=int(field in missing)
            tally["max_consecutive_misses"]=max(tally["max_consecutive_misses"],count)
        all_expected+=len(expected);all_recognized+=len(expected&actual)
        diagnostic[ident]={"expected_fields":sorted(expected),"recognized_fields":sorted(actual),"not_reconfirmed":sorted(missing),"consecutive_misses":streaks,
                           "reason":"room_not_matched" if not matched else "partial_or_conflicting_fields" if missing else "recognized"}
    diagnostic["_summary"]={"expected":all_expected,"recognized":all_recognized,"missing":all_expected-all_recognized,
                             "by_field":summary,"checked_at":iso(now)}
    return diagnostic

def fee_history_key(scope,ident,field):
    return ("building:"+ident if scope=="building" else ident)+"|"+field

def record_fee_pair(history,confirmed,scope,ident,building_id,url,fields,now):
    """Both numeric bounds and component disagreement are one observation."""
    lo=fields.get("service_cost_min",{});hi=fields.get("service_cost_max",{})
    lo_key=fee_history_key(scope,ident,"service_cost_min");hi_key=fee_history_key(scope,ident,"service_cost_max")
    metadata=lo.get("fee_conflict")
    if (not valid("service_cost_min",lo.get("value")) or not valid("service_cost_max",hi.get("value"))
        or lo["value"]>hi["value"] or metadata!=hi.get("fee_conflict") or (metadata is not None and type(metadata) is not bool)):
        for key in (lo_key,hi_key):
            if key in history and history[key].get("source")==url:history[key]["count"]=0
        return
    count=1
    previous_low=history.get(lo_key,{});previous_high=history.get(hi_key,{})
    if (previous_low.get("source")==previous_high.get("source")==url
        and previous_low.get("value")==lo["value"] and previous_high.get("value")==hi["value"]
        and previous_low.get("fee_conflict")==previous_high.get("fee_conflict")==metadata
        and previous_low.get("checked_at")==previous_high.get("checked_at")
        and previous_low.get("fee_pair_version")==previous_high.get("fee_pair_version")==1
        and previous_low.get("count",0)==previous_high.get("count",0)):
        count=previous_low["count"]+1
    for key,field,c in ((lo_key,"service_cost_min",lo),(hi_key,"service_cost_max",hi)):
        row={"building_id":building_id,"room_id":ident if scope=="room" else None,"field":field,"value":c["value"],
             "source":url,"checked_at":iso(now),"count":count,"evidence":c["evidence"],"fee_pair_version":1}
        if scope=="building":row.update({"scope":"building","fee_conflict":metadata})
        history[key]=row
    if count>=2:
        confirmed[lo_key]=dict(history[lo_key]);confirmed[hi_key]=dict(history[hi_key])

def refresh(catalog,policy,state,now,reader=fetch):
    groups=sources(catalog);history=state.setdefault("observations",{});attempts=state.setdefault("attempts",{});confirmed=state.setdefault("confirmed",{});discovery_state=state.setdefault("discoveries",{});misses=state.setdefault("field_misses",{})
    report={"checked_at":iso(now),"sources":{},"discoveries":[],"review_queue":[],"coverage":{},"field_diagnostics":{}}
    for b in catalog["buildings"]:
        urls=[u for u,g in groups.items() if g["building_id"]==b["id"]]
        rows=b.get("room_types") or []
        report["coverage"][b["id"]]={"provider":b["provider"],"official_page":b.get("official_url") or b.get("provider_url"),"known_room_types":len(rows),"registered_sources":urls,"status":"source_review" if urls else "adapter_or_room_identity_required","missing_catalog_fields":{k:sum(r.get(k) is None for r in rows) for k in ("rent_min","size_min_m2","capacity","furnished","private_bathroom","private_kitchen","allowance_claim","service_cost_min","service_cost_max")}}
    for url,group in groups.items():
        rule=policy.get("sources",{}).get(url,{})
        if not rule_valid(rule):
            report["sources"][url]="approval_required"
            for prior in history.values():
                if prior.get("source")==url:prior["count"]=0
            for prior in discovery_state.values():
                if prior.get("source")==url:prior["count"]=0;prior["status"]="approval_required"
            continue
        last=attempts.get(url,{})
        if last.get("paused"):report["sources"][url]="paused";continue
        if last.get("retry_at") and now<parse(last["retry_at"]):report["sources"][url]="retry_wait";continue
        if last.get("at") and (now-parse(last["at"])).total_seconds()<rule["minimum_interval_minutes"]*60:report["sources"][url]="not_due";continue
        attempts[url]={"at":iso(now)}
        try:
            html=render_public_brochure(url,rule) if rule.get("transport")=="browser" and reader is fetch else reader(url)
            found,new=read_rooms(html,group["provider"],group["rooms"],url,now)
            building_facts=read_building_fees(html,group["provider"],url) if group.get("building_fees") else {}
        except Exception as e:
            reason,transient,retry_after=classify_failure(e,now)
            attempt=attempts[url]
            attempt["reason"]=reason
            if transient:
                failures=last.get("failures",0)+1
                delay=max(rule["minimum_interval_minutes"],360*2**min(failures-1,3))
                due=now+dt.timedelta(minutes=delay)
                if retry_after and retry_after>due:due=retry_after
                attempt.update({"failures":failures,"retry_at":iso(due)})
                report["sources"][url]="retry_scheduled: "+reason
            else:
                attempt["paused"]=True
                report["sources"][url]="paused: "+reason
            report["field_diagnostics"][url]={"reason":reason,"detail":str(e)[:160],"retry_at":attempt.get("retry_at")}
            for prior in history.values():
                if prior.get("source")==url:prior["count"]=0
            for prior in discovery_state.values():
                if prior.get("source")==url:prior["count"]=0;prior["status"]="source_failed"
            # A failed observation never means zero availability, never resets old facts.
            continue
        diagnostic=field_diagnostics(group,found,building_facts,url,misses,now)
        has_observation=any(found.values()) or bool(new) or bool(building_facts)
        report["sources"][url]=("parsed_partial" if diagnostic["_summary"]["missing"] else "parsed") if has_observation else "unrecognized"
        report["field_diagnostics"][url]=diagnostic
        for x in new:report["discoveries"].append({"building_id":group["building_id"],"source":url,**x})
        track_discoveries(discovery_state,url,group,new,now)
        if not has_observation:attempts[url].update({"paused":True,"reason":"unrecognized"})
        rooms={r["id"]:r for r in group["rooms"]}
        # Missing/ambiguous field does not erase the canonical fact. It breaks a
        # consecutive-observation streak; require two new matches before publishing.
        for prior in history.values():
            if prior.get("source")==url and prior.get("field") not in (building_facts if prior.get("scope")=="building" else found.get(prior.get("room_id"),{})):
                prior["count"]=0
        if group.get("building_fees"):
            record_fee_pair(history,confirmed,"building",group["building_id"],group["building_id"],url,building_facts,now)
        for rid,fields in found.items():
            old=rooms[rid]
            if all(expected_source(old,k)==url for k in FEE_FIELDS):
                record_fee_pair(history,confirmed,"room",rid,group["building_id"],url,fields,now)
            for field,c in fields.items():
                if field in FEE_FIELDS or field not in FIELDS or not valid(field,c["value"]):continue
                if expected_source(old,field)!=url:continue
                if field=="capacity" and old.get("capacity_conflict"):continue
                k=rid+"|"+field;prior=history.get(k,{})
                if field in RENT_FIELDS:
                    if not candidate_rent(old,field,c,now,now):
                        if prior:prior["count"]=0
                        continue
                    if c.get("rent_basis")=="advertised_rent_excl_service_costs":
                        other_field="rent_max" if field=="rent_min" else "rent_min"
                        other=fields.get(other_field,{})
                        if not valid(other_field,other.get("value")) or not candidate_rent(old,other_field,other,now,now) or any(c.get(attr)!=other.get(attr) for attr in ("rent_basis","effective_from")) or (c["value"]>other["value"] if field=="rent_min" else c["value"]<other["value"]):
                            if prior:prior["count"]=0
                            continue
                        c={**c,"range_pair":other["value"]}
                count=prior.get("count",0)+1 if prior.get("source")==url and all(prior.get(attr)==c.get(attr) for attr in ("value","rent_basis","effective_from","range_pair")) else 1
                history[k]={"room_id":rid,"building_id":group["building_id"],"field":field,"value":c["value"],"source":url,"checked_at":iso(now),"count":count,"evidence":c["evidence"]}
                for attr in ("rent_basis","effective_from","range_pair"):
                    if attr in c:history[k][attr]=c[attr]
                if count>=2 and c.get("rent_basis")!="advertised_rent_excl_service_costs":confirmed[k]=dict(history[k])
        # Confirm dated rental ranges atomically so one changed bound cannot erase or
        # combine with a bound confirmed in a different observation.
        for rid in found:
            low=history.get(rid+"|rent_min",{});high=history.get(rid+"|rent_max",{})
            if (low.get("rent_basis")==high.get("rent_basis")=="advertised_rent_excl_service_costs"
                and low.get("source")==high.get("source")==url
                and low.get("checked_at")==high.get("checked_at")==iso(now)
                and low.get("effective_from")==high.get("effective_from")
                and low.get("count",0)>=2 and high.get("count",0)>=2
                and low.get("range_pair")==high.get("value") and high.get("range_pair")==low.get("value")
                and low["value"]<=high["value"]):
                confirmed[rid+"|rent_min"]=dict(low);confirmed[rid+"|rent_max"]=dict(high)
    for key,x in list(discovery_state.items()):
        age=(now-parse(x["checked_at"])).total_seconds()
        group=groups.get(x["source"],{})
        if age>30*86400 or any(normalized(r["name"])==x["normalized_name"] for r in group.get("rooms",[])):
            discovery_state.pop(key);continue
        if not group or not rule_valid(policy.get("sources",{}).get(x["source"],{})):continue
        report["review_queue"].append({**x,"next_step":"Review canonical identity and field/source evidence before adding this room to the catalog."})
    eligible={}
    for k,x in confirmed.items():
        rule=policy.get("sources",{}).get(x["source"],{})
        if not rule_valid(rule) or x["field"] not in rule.get("publish_fields",[]) or x["count"]<2:continue
        age=(now-parse(x["checked_at"])).total_seconds()
        if not 0<=age<=30*86400:continue
        if x["source"] not in groups:continue
        if x.get("scope")=="building":
            group=groups[x["source"]]
            if not group.get("building_fees") or group["building_id"]!=x.get("building_id") or x.get("room_id") is not None or x["field"] not in FEE_FIELDS or not valid(x["field"],x.get("value")):continue
            eligible[k]=x;continue
        room=next((r for r in groups[x["source"]]["rooms"] if r["id"]==x["room_id"]),None)
        if not room or expected_source(room,x["field"])!=x["source"] or x["field"]=="capacity" and room.get("capacity_conflict"):continue
        if x["field"] in RENT_FIELDS:
            candidate=x
            if x.get("rent_basis") is None and room.get("rent_min") is not None:
                candidate={**x,"rent_basis":room.get("rent_basis")}
            if not candidate_rent(room,x["field"],candidate,parse(x["checked_at"]),now):continue
        eligible[k]=x
    patches=[]
    for k,x in eligible.items():
        if x["field"] in FEE_FIELDS:
            if x.get("fee_pair_version")!=1 or not valid(x["field"],x.get("value")):continue
            scope="building" if x.get("scope")=="building" else "room"
            ident=x["building_id"] if scope=="building" else x["room_id"]
            counterpart="service_cost_max" if x["field"]=="service_cost_min" else "service_cost_min"
            other=eligible.get(fee_history_key(scope,ident,counterpart))
            if not other or other.get("fee_pair_version")!=1 or not valid(other["field"],other.get("value")) or any(other.get(a)!=x.get(a) for a in ("source","checked_at","fee_conflict","scope")):continue
            if (x["value"]>other["value"] if x["field"]=="service_cost_min" else x["value"]<other["value"]):continue
            if scope=="room" and x["building_id"]=="xior-brinktoren" and XIOR_FEES.get(x["source"])==x["building_id"]:
                # Once a newer building-wide range/conflict is confirmed, never
                # resurrect a previously fixed room fee from collector history.
                bl=eligible.get(fee_history_key("building",x["building_id"],"service_cost_min"))
                bh=eligible.get(fee_history_key("building",x["building_id"],"service_cost_max"))
                if bl and bh and bl["checked_at"]>=x["checked_at"] and (bl["value"]!=bh["value"] or bl.get("fee_conflict") is True):continue
        if x["field"] in RENT_FIELDS and x.get("rent_basis")=="advertised_rent_excl_service_costs":
            other=eligible.get(x["room_id"]+"|"+("rent_max" if x["field"]=="rent_min" else "rent_min"))
            if not other or any(other.get(a)!=x.get(a) for a in ("source","checked_at","rent_basis","effective_from")):continue
            if (x["value"]>other["value"] if x["field"]=="rent_min" else x["value"]<other["value"]):continue
        # Share structured value/provenance only; raw page evidence stays private.
        patch={f:x[f] for f in ("building_id","room_id","field","value","source","checked_at")}
        if x.get("scope")=="building":patch.update({"scope":"building","fee_conflict":x.get("fee_conflict")})
        if x["field"] in RENT_FIELDS:
            for attr in ("rent_basis","effective_from"):
                if attr in x:patch[attr]=x[attr]
        patches.append(patch)
    return report,{"version":1,"generated_at":iso(now),"facts":patches}
def main():
    a=argparse.ArgumentParser();a.add_argument("--policy",type=Path,default=STATE/"policy.json");a.add_argument("--plan",action="store_true");a.add_argument("--publish",action="store_true",help="write approved snapshot to the dedicated owner-configured KV namespace");args=a.parse_args()
    catalog=load(CATALOG);groups=sources(catalog)
    if args.plan:
        print(json.dumps({url:{"provider":v["provider"],"building_id":v["building_id"],"rooms":[r["id"] for r in v["rooms"]]} for url,v in groups.items()},indent=2));return
    # OS-released lock is safe after a crashed process. Never unlink the lock inode.
    STATE.mkdir(parents=True,exist_ok=True);lock=STATE/"refresh.lock"
    with refresh_lock(lock):
        policy=load(args.policy,{"sources":{}});state=load(STATE/"state.json",{});now=dt.datetime.now(dt.timezone.utc)
        report,snapshot=refresh(catalog,policy,state,now)
        write(STATE/"state.json",state);write(STATE/"report.json",report);write(STATE/"review-queue.json",report["review_queue"]);write(STATE/"public-facts.json",snapshot)
        print(f"{len(snapshot['facts'])} confirmed public fields; see private report and public-facts.json")
        if args.publish:
            if policy.get("publication_enabled") is not True:raise SystemExit("Owner publication approval required")
            account=os.environ["AHI_CATALOG_CF_ACCOUNT"];namespace=os.environ["AHI_CATALOG_CF_NAMESPACE"];token=os.environ["AHI_CATALOG_CF_TOKEN"]
            if not re.fullmatch("[a-f0-9]{32}",account) or not re.fullmatch("[a-f0-9]{32}",namespace):raise SystemExit("Invalid dedicated namespace identifiers")
            # Prevent reuse of either existing project's KV namespace.
            if namespace in {"145fe41fcbe64585a5540688deb1f724","d7ddcd005d984ee8b3921b334662a1ee"}:raise SystemExit("Use a separate catalog namespace")
            url=f"https://api.cloudflare.com/client/v4/accounts/{account}/storage/kv/namespaces/{namespace}/values/catalog-facts-v1"
            req=urllib.request.Request(url,data=json.dumps(snapshot).encode(),headers={"Authorization":"Bearer "+token,"Content-Type":"application/json"},method="PUT")
            with urllib.request.build_opener(NoRedirect()).open(req,timeout=15) as response:
                if not json.load(response).get("success"):raise SystemExit("Publication not confirmed")
            print("Dedicated catalog snapshot publication confirmed")
if __name__=="__main__":main()
