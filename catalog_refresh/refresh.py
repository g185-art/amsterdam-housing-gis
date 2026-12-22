#!/usr/bin/env python3
"""Opt-in source-approved catalog refresh; no live inventory, logins or public writes by default."""
import argparse, datetime as dt, json, os, re, tempfile, urllib.request, urllib.error
from pathlib import Path
from urllib.parse import urlparse
from .adapters import read_rooms
ROOT=Path(__file__).resolve().parents[1]
CATALOG=ROOT/"data/processed/student_housing_buildings.json"
STATE=ROOT/"work/catalog-refresh"
FIELDS={"rent_min","rent_max","size_m2","size_min_m2","size_max_m2","capacity","private_kitchen","private_bathroom","furnished","allowance_claim","service_cost_min","service_cost_max"}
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
            alt=r.get("rent_source_url")
            if alt and alt!=u:
                ap=urlparse(alt)
                if ap.scheme=="https" and ap.hostname in HOSTS.get(b["provider"],set()) and not ap.query and not ap.fragment and not ap.username and not ap.password:
                    groups.setdefault(alt,{"provider":b["provider"],"building_id":b["id"],"rooms":[]})["rooms"].append(r)
        # Explicit public brochure for discovery, not inventory; no stable ID invented.
        if b["provider"] in ("xior","social-hub","campus") and not b.get("room_types"):
            u=b.get("housing_source_url") or b.get("official_url")
            if u and urlparse(u).hostname in HOSTS[b["provider"]]:groups.setdefault(u,{"provider":b["provider"],"building_id":b["id"],"rooms":[]})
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
            isinstance(rule.get("publish_fields",[]),list) and set(rule.get("publish_fields",[]))<=FIELDS and
            (not rule.get("publish_fields") or rule.get("public_republication") is True and bool(rule.get("publication_evidence"))))
def valid(field,value):
    if field in {"private_kitchen","private_bathroom","furnished","allowance_claim"}:return type(value) is bool
    return type(value) in (int,float) and 0<value<(100 if field=="capacity" else 100000) and (field!="capacity" or value==int(value))
def refresh(catalog,policy,state,now,reader=fetch):
    groups=sources(catalog);history=state.setdefault("observations",{});attempts=state.setdefault("attempts",{})
    report={"checked_at":iso(now),"sources":{},"discoveries":[],"coverage":{}}
    for b in catalog["buildings"]:
        urls=[u for u,g in groups.items() if g["building_id"]==b["id"]]
        report["coverage"][b["id"]]={"provider":b["provider"],"official_page":b.get("official_url") or b.get("provider_url"),"known_room_types":len(b.get("room_types") or []),"registered_sources":urls,"status":"source_review" if urls else "adapter_or_room_identity_required"}
    for url,group in groups.items():
        rule=policy.get("sources",{}).get(url,{})
        if not rule_valid(rule):report["sources"][url]="approval_required";continue
        last=attempts.get(url,{})
        if last.get("paused"):report["sources"][url]="paused";continue
        if last.get("at") and (now-parse(last["at"])).total_seconds()<rule["minimum_interval_minutes"]*60:report["sources"][url]="not_due";continue
        attempts[url]={"at":iso(now)}
        try:found,new=read_rooms(reader(url),group["provider"],group["rooms"],url,now)
        except Exception as e:
            attempts[url]["paused"]=True;report["sources"][url]="paused: "+str(e)[:160]
            for prior in history.values():
                if prior.get("source")==url:prior["count"]=0
            # A failed observation never means zero availability, never resets old facts.
            continue
        report["sources"][url]="parsed" if found or new else "unrecognized"
        for x in new:report["discoveries"].append({"building_id":group["building_id"],"source":url,**x})
        if not found and not new:attempts[url]["paused"]=True
        rooms={r["id"]:r for r in group["rooms"]}
        # Missing/ambiguous field does not erase the canonical fact. It breaks a
        # consecutive-observation streak; require two new matches before publishing.
        for prior in history.values():
            if prior.get("source")==url and prior.get("field") not in found.get(prior.get("room_id"),{}):
                prior["count"]=0
        for rid,fields in found.items():
            old=rooms[rid]
            for field,c in fields.items():
                if field not in FIELDS or not valid(field,c["value"]):continue
                if field in ("rent_min","rent_max"):
                    if old.get("rent_basis") not in ("advertised_starting_price","advertised_rent_excl_service_costs"):continue
                    if old.get("rent_source_url") and url!=old["rent_source_url"]:continue
                    if field=="rent_max" and old.get("rent_basis")=="advertised_starting_price":continue
                k=rid+"|"+field;prior=history.get(k,{})
                count=prior.get("count",0)+1 if prior.get("value")==c["value"] and prior.get("source")==url else 1
                history[k]={"room_id":rid,"building_id":group["building_id"],"field":field,"value":c["value"],"source":url,"checked_at":iso(now),"count":count,"evidence":c["evidence"]}
    patches=[]
    for k,x in history.items():
        rule=policy.get("sources",{}).get(x["source"],{})
        if not rule_valid(rule) or x["field"] not in rule.get("publish_fields",[]) or x["count"]<2:continue
        if attempts.get(x["source"],{}).get("paused"):continue
        age=(now-parse(x["checked_at"])).total_seconds()
        if not 0<=age<=30*86400:continue
        if x["source"] not in groups:continue
        room=next((r for r in groups[x["source"]]["rooms"] if r["id"]==x["room_id"]),None)
        if not room:continue
        # Share structured value/provenance only; raw page evidence stays private.
        patches.append({f:x[f] for f in ("building_id","room_id","field","value","source","checked_at")})
    return report,{"version":1,"generated_at":iso(now),"facts":patches}
def main():
    a=argparse.ArgumentParser();a.add_argument("--policy",type=Path,default=STATE/"policy.json");a.add_argument("--plan",action="store_true");a.add_argument("--publish",action="store_true",help="write approved snapshot to the dedicated owner-configured KV namespace");args=a.parse_args()
    catalog=load(CATALOG);groups=sources(catalog)
    if args.plan:
        print(json.dumps({url:{"provider":v["provider"],"building_id":v["building_id"],"rooms":[r["id"] for r in v["rooms"]]} for url,v in groups.items()},indent=2));return
    # Lock via exclusive file: overlapping cron jobs must not double-count.
    STATE.mkdir(parents=True,exist_ok=True);lock=STATE/"refresh.lock"
    try:fd=os.open(lock,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
    except FileExistsError:raise SystemExit("Refresh lock exists; check running process. No concurrent fetch.")
    os.close(fd)
    try:
        policy=load(args.policy,{"sources":{}});state=load(STATE/"state.json",{});now=dt.datetime.now(dt.timezone.utc)
        report,snapshot=refresh(catalog,policy,state,now)
        write(STATE/"state.json",state);write(STATE/"report.json",report);write(STATE/"public-facts.json",snapshot)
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
    finally:lock.unlink(missing_ok=True)
if __name__=="__main__":main()
