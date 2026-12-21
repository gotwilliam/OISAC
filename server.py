import html as html_mod
import asyncio, time, re, json, xml.etree.ElementTree as ET
from datetime import datetime, timezone, timedelta
import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
_cache = {}
UA = {"User-Agent": "curl/8.5.0", "Accept": "*/*"}

async def cached(key, ttl, fn):
    now = time.time()
    if key in _cache and now - _cache[key][0] < ttl:
        return _cache[key][1]
    try:
        val = await fn()
        val["ok"] = True
    except Exception as e:
        if key in _cache:
            return {**_cache[key][1], "stale": True}
        return {"ok": False, "error": str(e)[:120]}
    val["fetched"] = datetime.now(timezone.utc).isoformat()
    _cache[key] = (now, val)
    return val

async def get(url, **kw):
    async with httpx.AsyncClient(timeout=25, follow_redirects=True, headers=UA) as c:
        r = await c.get(url, **kw); r.raise_for_status(); return r

def parse_rss(text, n=12):
    root = ET.fromstring(text); out = []
    for it in root.iter("item"):
        out.append({"title": (it.findtext("title") or "").strip(), "link": (it.findtext("link") or "").strip(),
                    "date": (it.findtext("pubDate") or "").strip()})
        if len(out) >= n: break
    return out

BROWSER = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
           "Accept": "application/rss+xml,application/xml,text/xml,*/*;q=0.8", "Accept-Language": "en-US,en;q=0.9"}

async def cisa_rss(url, n):
    """CISA feeds block some cloud IPs. Try direct, then a browser-style request, then a public RSS relay."""
    errs = []
    for hdr in (UA, BROWSER):
        try:
            async with httpx.AsyncClient(timeout=25, follow_redirects=True, headers=hdr) as c:
                r = await c.get(url); r.raise_for_status()
                return parse_rss(r.text, n)
        except Exception as e:
            errs.append("direct " + str(e)[:60])
    try:
        async with httpx.AsyncClient(timeout=30, follow_redirects=True, headers=BROWSER) as c:
            r = await c.get("https://api.rss2json.com/v1/api.json", params={"rss_url": url}); r.raise_for_status()
            j = r.json()
            if j.get("status") == "ok" and j.get("items"):
                return [{"title": i["title"].strip(), "link": i["link"].strip(), "date": i.get("pubDate", "")} for i in j["items"][:n]]
            errs.append("relay " + str(j)[:60])
    except Exception as e:
        errs.append("relay " + str(e)[:60])
    try:
        async with httpx.AsyncClient(timeout=30, follow_redirects=True, headers=BROWSER) as c:
            r = await c.get("https://api.allorigins.win/raw", params={"url": url}); r.raise_for_status()
            return parse_rss(r.text, n)
    except Exception as e:
        errs.append("relay2 " + str(e)[:60])
    raise Exception(" | ".join(errs))

@app.get("/api/kev")
async def kev():
    async def f():
        d = (await get("https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json")).json()
        v = sorted(d["vulnerabilities"], key=lambda x: x["dateAdded"], reverse=True)
        cutoff = (datetime.now(timezone.utc) - timedelta(days=7)).strftime("%Y-%m-%d")
        recent = [x for x in v if x["dateAdded"] >= cutoff]
        return {"total": d["count"], "version": d["catalogVersion"], "last7": len(recent),
                "ransom7": sum(1 for x in recent if x.get("knownRansomwareCampaignUse") == "Known"),
                "items": [{"cve": x["cveID"], "vendor": x["vendorProject"], "product": x["product"], "name": x["vulnerabilityName"],
                           "added": x["dateAdded"], "due": x["dueDate"], "ransom": x.get("knownRansomwareCampaignUse") == "Known"} for x in v[:14]]}
    return await cached("kev", 900, f)

@app.get("/api/ics")
async def ics():
    async def f():
        items = await cisa_rss("https://www.cisa.gov/cybersecurity-advisories/ics-advisories.xml", 14)
        return {"items": items}
    return await cached("ics", 900, f)

@app.get("/api/advisories")
async def adv():
    async def f():
        return {"items": await cisa_rss("https://www.cisa.gov/cybersecurity-advisories/all.xml", 10)}
    return await cached("adv", 900, f)

CRIT = ("energy","utilit","health","transport","telecom","manufactur","government","public sector","construction","logistic","water","oil")
@app.get("/api/ransom")
async def ransom():
    async def f():
        d = (await get("https://api.ransomware.live/v2/recentvictims")).json()
        now = datetime.now(timezone.utc); out = []; c24 = 0; crit24 = 0
        for x in d:
            ts = x.get("discovered") or x.get("attackdate") or ""
            try: t = datetime.fromisoformat(ts.replace("Z","+00:00").replace(" ","T"))
            except Exception: continue
            if t.tzinfo is None: t = t.replace(tzinfo=timezone.utc)
            age = (now - t).total_seconds()/3600
            act = (x.get("activity") or "")
            crit = any(k in act.lower() for k in CRIT)
            if age <= 24: c24 += 1; crit24 += crit
            out.append({"victim": x.get("victim",""), "group": x.get("group",""), "sector": act or "Unknown",
                        "country": x.get("country",""), "ts": t.isoformat(), "crit": crit})
        out.sort(key=lambda r: r["ts"], reverse=True)
        crit_items = [r for r in out if r["crit"]][:12]
        return {"last24": c24, "crit24": crit24, "items": crit_items, "all": out[:6]}
    return await cached("ransom", 600, f)

@app.get("/api/faa")
async def faa():
    async def f():
        root = ET.fromstring((await get("https://nasstatus.faa.gov/api/airport-status-information")).text)
        res = {"stops": [], "gdp": [], "delays": [], "closures": [], "updated": root.findtext("Update_Time")}
        for dt in root.iter("Delay_type"):
            name = dt.findtext("Name") or ""
            if "Ground Stop" in name:
                res["stops"] = [{"arpt": p.findtext("ARPT"), "reason": p.findtext("Reason"), "end": p.findtext("End_Time")} for p in dt.iter("Program")]
            elif "Ground Delay" in name:
                res["gdp"] = [{"arpt": p.findtext("ARPT"), "reason": p.findtext("Reason"), "avg": p.findtext("Avg")} for p in dt.iter("Ground_Delay")]
            elif "General" in name:
                res["delays"] = [{"arpt": p.findtext("ARPT"), "reason": p.findtext("Reason")} for p in dt.iter("Delay")]
            elif "Clos" in name:
                res["closures"] = [{"arpt": p.findtext("ARPT"), "reason": p.findtext("Reason")} for p in dt.iter("Airport")]
        return res
    return await cached("faa", 180, f)

SERVICES = {"Cloudflare": "https://www.cloudflarestatus.com/api/v2/summary.json",
            "GitHub": "https://www.githubstatus.com/api/v2/summary.json",
            "Discord": "https://discordstatus.com/api/v2/summary.json",
            "OpenAI": "https://status.openai.com/api/v2/summary.json",
            "Zoom": "https://status.zoom.us/api/v2/summary.json",
            "Atlassian": "https://status.atlassian.com/api/v2/summary.json"}
@app.get("/api/services")
async def services():
    async def f():
        out = []
        for n, u in SERVICES.items():
            try:
                d = (await get(u)).json()
                out.append({"name": n, "indicator": d["status"]["indicator"], "desc": d["status"]["description"],
                            "incidents": [i["name"] for i in d.get("incidents", [])][:2]})
            except Exception:
                out.append({"name": n, "indicator": "unknown", "desc": "No data", "incidents": []})
        return {"items": out}
    return await cached("svc", 240, f)


@app.get("/api/cyberattacks")
async def cyberattacks(days: int = 90):
    days = max(7, min(days, 120))
    async def f():
        d = None
        for _ in range(1):
            try:
                d = (await get("https://api.ransomware.live/v2/recentcyberattacks")).json()
                if isinstance(d, list): break
            except Exception:
                pass
        if not isinstance(d, list): raise RuntimeError("rate limited")
        return {"items": d}
    r = await cached("rca", 1800, f)
    if not r.get("ok"):
        return r
    cut = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")
    items = [{"date": x.get("date"), "country": x.get("country"), "victim": x.get("victim"), "title": x.get("title"),
              "summary": (x.get("summary") or x.get("description") or "")[:260], "url": x.get("url") or x.get("link"),
              "gang": x.get("claim_gang"), "domain": x.get("domain")}
             for x in r["items"] if (x.get("date") or "") >= cut]
    items.sort(key=lambda x: x["date"], reverse=True)
    return {"ok": True, "items": items, "days": days, "fetched": r.get("fetched"),
            "oldest": min([x["date"] for x in r["items"] if x.get("date")] or [None])}

@app.get("/api/gdacs")
async def gdacs():
    async def f():
        out = []
        for t in ("TC", "FL", "VO", "WF"):
            try:
                d = (await get(f"https://www.gdacs.org/gdacsapi/api/events/geteventlist/MAP?eventtype={t}")).json()
            except Exception:
                continue
            for ft in d.get("features", []):
                p = ft["properties"]; g = ft["geometry"]
                if g.get("type") != "Point" or p.get("iscurrent") == "false":
                    continue
                out.append({"id": f"{t}{p['eventid']}", "type": t, "name": p.get("name"), "level": p.get("alertlevel"),
                            "country": p.get("country"), "from": p.get("fromdate"), "to": p.get("todate"),
                            "lon": g["coordinates"][0], "lat": g["coordinates"][1], "url": p.get("url", {}).get("report")})
        seen = {}
        for o in out: seen[o["id"]] = o
        return {"items": list(seen.values())}
    return await cached("gdacs", 1200, f)

# ---------------- NEWS (multi-outlet verification) ----------------
NEWS_FEEDS = {
 "BBC": "https://feeds.bbci.co.uk/news/world/rss.xml", "Al Jazeera": "https://www.aljazeera.com/xml/rss/all.xml",
 "NPR": "https://feeds.npr.org/1004/rss.xml", "The Guardian": "https://www.theguardian.com/world/rss",
 "DW": "https://rss.dw.com/xml/rss-en-world", "France 24": "https://www.france24.com/en/rss",
 "New York Times": "https://rss.nytimes.com/services/xml/rss/nyt/World.xml", "Sky News": "https://feeds.skynews.com/feeds/rss/world.xml",
 "CBS News": "https://www.cbsnews.com/latest/rss/world", "ABC News": "https://abcnews.go.com/abcnews/internationalheadlines",
 "Politico": "https://rss.politico.com/politics-news.xml", "Ukrinform": "https://www.ukrinform.net/rss/block-lastnews"}
GOV_FEEDS = {
 "UN News": "https://news.un.org/feed/subscribe/en/news/all/rss.xml", "UK Government": "https://www.gov.uk/search/news-and-communications.atom",
 "US Dept of Defense": "https://www.defense.gov/DesktopModules/ArticleCS/RSS.ashx?ContentType=1&Site=945&max=10",
 "The White House": "https://www.whitehouse.gov/news/feed/"}
GAZ = {  # keyword -> (label, lat, lon, conflict id or None)
 "ukraine":("Ukraine",49,32,"ukraine"),"kyiv":("Kyiv",50.45,30.52,"ukraine"),"kiev":("Kyiv",50.45,30.52,"ukraine"),"russia":("Russia",55.7,37.6,"ukraine"),"crimea":("Crimea",45,34,"ukraine"),"zelensky":("Ukraine",49,32,"ukraine"),"kremlin":("Moscow",55.75,37.6,"ukraine"),"putin":("Moscow",55.75,37.6,"ukraine"),
 "hormuz":("Strait of Hormuz",26.6,56.3,"iran"),"iran":("Iran",32,53,"iran"),"tehran":("Tehran",35.7,51.4,"iran"),"irgc":("Iran",32,53,"iran"),"tanker":("Gulf",26.5,56,"iran"),"persian gulf":("Gulf",26.5,52,"iran"),
 "gaza":("Gaza",31.45,34.4,"gaza"),"hamas":("Gaza",31.45,34.4,"gaza"),"israel":("Israel",31.5,34.9,"gaza"),"west bank":("West Bank",32,35.2,"gaza"),
 "lebanon":("Lebanon",33.5,35.7,"lebanon"),"hezbollah":("Lebanon",33.5,35.7,"lebanon"),"beirut":("Beirut",33.9,35.5,"lebanon"),
 "sudan":("Sudan",13.2,29.5,"sudan"),"khartoum":("Khartoum",15.5,32.5,"sudan"),"darfur":("Darfur",13.5,25,"sudan"),"el obeid":("El Obeid",13.2,30.2,"sudan"),
 "yemen":("Yemen",15.4,44.2,"yemen"),"houthi":("Yemen",15.4,44.2,"yemen"),"red sea":("Red Sea",18,40,"yemen"),
 "myanmar":("Myanmar",21.5,96,"myanmar"),"congo":("DR Congo",-1.7,29.2,"drc"),"m23":("DR Congo",-1.7,29.2,"drc"),"goma":("Goma",-1.68,29.22,"drc"),
 "mali":("Mali",14.5,-1.5,"sahel"),"burkina":("Burkina Faso",12.3,-1.5,"sahel"),"niger ":("Niger",16,8,"sahel"),"sahel":("Sahel",14.5,-1.5,"sahel"),
 "ethiopia":("Ethiopia",9,38.7,"ethiopia"),"somalia":("Somalia",3.5,45.5,"somalia"),"nigeria":("Nigeria",9,8,"nigeria"),"boko haram":("Nigeria",11,13,"nigeria"),
 "south sudan":("South Sudan",7.5,30,"ssudan"),"haiti":("Haiti",18.55,-72.3,"haiti"),"mexico":("Mexico",24.5,-104.5,"mexico"),"syria":("Syria",35,38.5,"syria"),"damascus":("Damascus",33.5,36.3,"syria"),
 "pakistan":("Pakistan",30,70,"afgpak"),"afghanistan":("Afghanistan",33,66,"afgpak"),"kashmir":("Kashmir",34,74.5,"kashmir"),"india":("India",22,79,None),
 "taiwan":("Taiwan",24,121,"taiwan"),"north korea":("North Korea",40,127,"korea"),"south china sea":("South China Sea",12,114,"scs"),"venezuela":("Venezuela",7,-66,"venez"),"colombia":("Colombia",5,-73,"colombia"),
 "china":("China",35,103,None),"iraq":("Iraq",33.3,44.4,"iraq"),"libya":("Libya",32.5,15,"libya"),"mozambique":("Mozambique",-12.5,40,"moz"),"cambodia":("Cambodia",14.4,103,"thkh"),
 "armenia":("Armenia",40,45,"armaz"),"azerbaijan":("Azerbaijan",40.4,49.9,"armaz"),"turkey":("Turkey",39,35,None),"syria ":("Syria",35,38.5,"syria"),
 "washington":("Washington",38.9,-77,None),"white house":("Washington",38.9,-77,None),"congress":("Washington",38.9,-77,None),"senate":("Washington",38.9,-77,None),
 "europe":("Europe",50,10,None),"london":("London",51.5,-0.12,None),"paris":("Paris",48.85,2.35,None),"germany":("Germany",51,10,None),"japan":("Japan",36,138,None),"australia":("Australia",-25,134,None),"brazil":("Brazil",-10,-52,None),"canada":("Canada",56,-106,None),"egypt":("Egypt",26,30,None),"saudi":("Saudi Arabia",24,45,None),"qatar":("Qatar",25.3,51.2,None),"oman":("Oman",21,57,None),"jordan":("Jordan",31,36,None),"philippines":("Philippines",12,122,None)}
STOP = set("the a an and or of in on at to for from with by as is are was were be been it its this that these those after before over under into amid says said say new news live latest update how why what who when will could would may might more most than about out up down off not no has have had his her their they them he she we you our us".split())
def toks(t):
    return {w for w in re.findall(r"[a-z0-9']+", t.lower()) if len(w) > 3 and w not in STOP}
def parse_feed(txt, name):
    out = []
    try:
        root = ET.fromstring(txt)
    except Exception:
        return out
    for it in list(root.iter("item")) + list(root.iter("{http://www.w3.org/2005/Atom}entry")):
        def g(*tags):
            for t in tags:
                e = it.find(t)
                if e is not None and (e.text or e.get("href")): return (e.text or e.get("href")).strip()
            return ""
        title = re.sub(r"<[^>]+>", "", g("title", "{http://www.w3.org/2005/Atom}title"))
        link = g("link") or g("{http://www.w3.org/2005/Atom}link")
        d = g("pubDate", "{http://www.w3.org/2005/Atom}updated", "{http://www.w3.org/2005/Atom}published", "{http://purl.org/dc/elements/1.1/}date")
        try:
            from email.utils import parsedate_to_datetime
            try: dt = parsedate_to_datetime(d)
            except Exception: dt = datetime.fromisoformat(d.replace("Z", "+00:00"))
            if dt.tzinfo is None: dt = dt.replace(tzinfo=timezone.utc)
        except Exception:
            continue
        if title: out.append({"src": name, "title": title, "url": link, "ts": dt.timestamp()})
    return out
def geo(title):
    t = " " + title.lower() + " "
    best = None
    for k, v in GAZ.items():
        i = t.find(k)
        if i >= 0 and (best is None or i < best[0]): best = (i, v)
    if not best: return None
    v = best[1]
    return {"place": v[0], "lat": v[1], "lon": v[2], "conflict": v[3]}
@app.get("/api/news")
async def news():
    async def f():
        async def one(n, u, gov):
            try:
                r = await get(u)
                its = parse_feed(r.text, n)
                for i in its: i["gov"] = gov
                return its
            except Exception:
                return []
        res = await asyncio.gather(*[one(n, u, False) for n, u in NEWS_FEEDS.items()], *[one(n, u, True) for n, u in GOV_FEEDS.items()])
        cut = time.time() - 48 * 3600
        items = [i for r in res for i in r if i["ts"] >= cut]
        ok = [n for n, r in zip(list(NEWS_FEEDS) + list(GOV_FEEDS), res) if r]
        media = [i for i in items if not i["gov"]]
        clusters = []
        for i in sorted(media, key=lambda x: -x["ts"]):
            tk = toks(i["title"]); i["tk"] = tk
            best = None; bs = 0
            for c in clusters:
                inter = len(tk & c["tk"])
                if inter >= 3 and inter / max(1, min(len(tk), len(c["tk"]))) >= 0.45 and inter > bs:
                    best, bs = c, inter
            if best:
                if all(x["src"] != i["src"] for x in best["items"]): best["items"].append(i); best["tk"] |= tk
            else:
                clusters.append({"tk": set(tk), "items": [i]})
        out = []
        for c in clusters:
            its = c["items"]; n = len(its)
            out.append({"title": its[0]["title"], "ts": max(x["ts"] for x in its), "n": n, "status": "VERIFIED" if n >= 3 else "DEVELOPING" if n == 2 else "SINGLE",
                        "sources": [{"name": x["src"], "title": x["title"], "url": x["url"], "ts": x["ts"]} for x in its], "geo": geo(" ".join(x["title"] for x in its))})
        for i in items:
            if i["gov"]:
                out.append({"title": i["title"], "ts": i["ts"], "n": 1, "status": "GOVERNMENT", "sources": [{"name": i["src"], "title": i["title"], "url": i["url"], "ts": i["ts"]}], "geo": geo(i["title"])})
        out.sort(key=lambda x: -x["ts"])
        return {"items": out[:400], "feeds_ok": ok, "feeds_all": list(NEWS_FEEDS) + list(GOV_FEEDS), "gov": list(GOV_FEEDS)}
    return await cached("news", 600, f)

# ---------------- UKRAINE FRONT LINE (DeepState) ----------------
@app.get("/api/frontline/ukraine")
async def front_ukraine():
    async def f():
        d = (await get("https://deepstatemap.live/api/history/last")).json()
        polys, pts = [], []
        def rc(c): return [round(c[0], 4), round(c[1], 4)]
        for ft in d["map"]["features"]:
            nm = (ft["properties"].get("name") or ""); en = nm.split("///")[1].strip() if "///" in nm else nm
            g = ft["geometry"]; low = en.lower()
            if g["type"] == "Polygon":
                kind = "occupied" if "occupied" in low or "cadr" in low else "liberated" if "liberated" in low else "unknown" if "unknown" in low else None
                if kind: polys.append({"kind": kind, "name": en[:60], "c": [[rc(p) for p in ring] for ring in g["coordinates"]]})
            elif g["type"] == "Point":
                pts.append({"name": en[:90], "kind": "attack" if "direction of attack" in low else "unit", "ll": [round(g["coordinates"][1], 4), round(g["coordinates"][0], 4)]})
        return {"asof": d.get("datetime"), "polys": polys, "points": pts}
    return await cached("front_ua", 1800, f)

# ---------------- GRID ----------------
import os, html as _html
@app.get("/api/grid")
async def grid():
    async def f():
        out = {"texas": None, "east": None, "west": None, "counties": None}
        try:
            t = (await get("https://www.ercot.com/content/cdr/html/real_time_system_conditions.html")).text
            txt = re.sub(r"<[^>]+>", " ", t); txt = re.sub(r"\s+", " ", txt)
            def num(label):
                m = re.search(re.escape(label) + r"\s*(-?[\d.]+)", txt); return float(m.group(1)) if m else None
            out["texas"] = {"freq": num("Current Frequency"), "demand": num("Actual System Demand"), "capacity": num("Total System Capacity (not including Ancillary Services)"),
                            "wind": num("Total Wind Output"), "solar": num("Total PVGR Output"),
                            "updated": (re.search(r"Last Updated: ([A-Za-z]+ \d+, \d+ [\d:]+)", txt) or [None, None])[1]}
        except Exception:
            pass
        key = os.environ.get("EIA_API_KEY")
        if key:
            EAST = ["MIDA", "CENT", "NY", "SE", "FLA", "NE", "TEN", "CAR", "MIDW"]
            WEST = ["NW", "CAL", "SW"]
            try:
                p = [("api_key", key), ("frequency", "hourly"), ("data[0]", "value"), ("sort[0][column]", "period"), ("sort[0][direction]", "desc"), ("length", "400")]
                p += [("facets[respondent][]", r) for r in EAST + WEST] + [("facets[type][]", "D"), ("facets[type][]", "DF")]
                rows = (await get("https://api.eia.gov/v2/electricity/rto/region-data/data/", params=p)).json()["response"]["data"]
                per = {}
                for r in rows:
                    per.setdefault(r["respondent"], {}).setdefault(r["type"], {}).setdefault(r["period"], float(r["value"]))
                def agg(group, nm):
                    regs = []; dsum = 0; fsum = 0; per_used = None
                    for g in group:
                        d = per.get(g, {}).get("D", {}); f = per.get(g, {}).get("DF", {})
                        common = [t for t in d if t in f]
                        if not common: continue
                        t = max(common)
                        regs.append({"id": g, "demand": d[t], "forecast": f[t], "period": t})
                        dsum += d[t]; fsum += f[t]; per_used = t if per_used is None else min(per_used, t)
                    if not regs: return None
                    return {"demand": dsum, "forecast": fsum, "period": per_used, "regions": regs}
                out["east"] = agg(EAST, "east"); out["west"] = agg(WEST, "west")
            except Exception as e:
                out["eia_error"] = str(e)[:120]
        try:
            B = "https://poweroutmap.com/api/v1"
            nat = (await get(B + "/outages")).json()
            cs = []
            for off in (0, 500):
                r = (await get(B + "/outages/counties", params={"limit": 500, "offset": off})).json()
                cs += r.get("data", [])
                if len(r.get("data", [])) < 500: break
            dd = nat["data"]
            try:
                st = (await get(B + "/outages/states")).json().get("data", [])
                out["states_out"] = [{"st": x["state"], "out": x["customers_out"]} for x in st]
            except Exception:
                pass
            out["counties"] = [{"fips": c["fips"], "name": c["name"], "state": c["state"], "customers_out": c["customers_out"], "total_customers": c["customers"], "perc_out": round(c["share_out"] * 100, 2)} for c in cs]
            out["power"] = {"out": dd["customers_out"], "tracked": dd["coverage"]["customers_tracked"], "total": dd["coverage"]["customers"], "coverage": dd["coverage"]["share"], "states": dd["states_affected"], "counties": dd["counties_affected"],
                            "top_states": [{"st": x["state"], "name": x["name"], "out": x["customers_out"], "pct": round(x["share_out"] * 100, 2)} for x in dd["top_states"]], "updated": nat.get("meta", {}).get("updated")}
        except Exception as e:
            out["power_error"] = str(e)[:100]
        return out
    return await cached("grid", 240, f)


_CC = {}
def county_pt(state_fips, name):
    global _CC
    if not _CC:
        g = json.load(open("public/counties.geojson"))
        for f in g["features"]:
            polys = f["geometry"]["coordinates"] if f["geometry"]["type"] == "MultiPolygon" else [f["geometry"]["coordinates"]]
            xs = [c[0] for p in polys for c in p[0]]; ys = [c[1] for p in polys for c in p[0]]
            _CC[(f["id"][:2], f["properties"]["n"].lower().replace(" county", "").replace(" parish", ""))] = [(min(ys) + max(ys)) / 2, (min(xs) + max(xs)) / 2]
    return _CC.get((state_fips, name.lower().replace(" county", "").strip()))

def _cells(row):
    return [re.sub(r"\s+", " ", html_mod.unescape(re.sub(r"<[^>]+>", " ", c))).strip() for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", row, re.S)]

@app.get("/api/boil")
async def boil():
    async def f():
        items = []; srcs = []
        # Alaska DEC (point features, open notices only)
        try:
            r = (await get("https://dec.alaska.gov/arcgis/rest/services/EH/BWN_DND/FeatureServer/0/query", params={"where": "CLOSED_DATE IS NULL", "outFields": "TINWSYS_NAME,BWN_Issue_Date,TYPE_CODE_CV,NAME,D_POPULATION_COUNT", "outSR": 4326, "f": "geojson"})).json()
            n = 0
            for ft in r.get("features", []):
                p = ft["properties"]; c = ft["geometry"]["coordinates"]
                items.append({"st": "AK", "name": (p.get("TINWSYS_NAME") or "").title(), "ll": [c[1], c[0]], "kind": "DND" if (p.get("TYPE_CODE_CV") or "").startswith("DND") else "BOIL", "issued": datetime.fromtimestamp(p["BWN_Issue_Date"] / 1000, timezone.utc).strftime("%Y-%m-%d") if p.get("BWN_Issue_Date") else None, "pop": p.get("D_POPULATION_COUNT"), "src": "Alaska DEC", "url": "https://dec.alaska.gov/arcgis/rest/services/EH/BWN_DND/FeatureServer/0"}); n += 1
            srcs.append({"st": "AK", "n": n, "ok": True})
        except Exception:
            srcs.append({"st": "AK", "n": 0, "ok": False})
        # Washington DOH
        try:
            t = (await get("https://doh.wa.gov/community-and-environment/drinking-water/active-alerts")).text
            n = 0
            for row in re.findall(r"<tr.*?</tr>", t, re.S)[1:]:
                c = _cells(row); c = [x for x in c if x]
                if len(c) < 4: continue
                ll = county_pt("53", c[0])
                act = c[3]
                if ll and re.search(r"boil|drink|consume", act, re.I):
                    items.append({"st": "WA", "name": c[1], "county": c[0], "ll": ll, "kind": "BOIL" if re.search("boil", act, re.I) else "DND", "issued": c[2], "note": act, "src": "WA Dept of Health", "url": "https://doh.wa.gov/community-and-environment/drinking-water/active-alerts"}); n += 1
            srcs.append({"st": "WA", "n": n, "ok": True})
        except Exception:
            srcs.append({"st": "WA", "n": 0, "ok": False})
        # Mississippi MSDH
        try:
            t = (await get("https://msdh.ms.gov/safe-food-water-and-housing/water-supply/water-safety-notices")).text
            i = t.find('"activeAlerts":[')
            seg = t[i:].replace('\\/', '/')
            arr = json.JSONDecoder().raw_decode(seg[seg.index("["):])[0]
            n = 0
            for a in arr:
                ll = county_pt("28", a.get("county") or "")
                if ll:
                    ttl = a.get("title") or ""
                    items.append({"st": "MS", "name": ttl, "county": a.get("county"), "ll": ll, "kind": "BOIL" if re.search("boil", ttl, re.I) or True else "DND", "issued": (a.get("issued_at") or "")[:10], "pop": a.get("customers_affected"), "note": a.get("affected_area"), "src": "Mississippi State Dept of Health", "url": "https://msdh.ms.gov/safe-food-water-and-housing/water-supply/water-safety-notices"}); n += 1
            srcs.append({"st": "MS", "n": n, "ok": True})
        except Exception:
            srcs.append({"st": "MS", "n": 0, "ok": False})
        # Maine CDC (boil water orders table)
        try:
            t = (await get("https://www1.maine.gov/dhhs/mecdc/healthy-living/health-safety/drinking-water-safety/information-for-consumers/drinking-water-safety-alerts")).text
            n = 0
            tb = re.search(r"<table.*?</table>", t, re.S)
            for row in re.findall(r"<tr.*?</tr>", tb.group(0) if tb else "", re.S)[1:]:
                c = _cells(row)
                if len(c) < 8: continue
                ll = county_pt("23", c[4])
                if ll:
                    items.append({"st": "ME", "name": c[0], "county": c[4], "ll": ll, "kind": "BOIL", "issued": c[5], "note": c[7], "src": "Maine CDC", "url": "https://www1.maine.gov/dhhs/mecdc/healthy-living/health-safety/drinking-water-safety/information-for-consumers/drinking-water-safety-alerts"}); n += 1
            srcs.append({"st": "ME", "n": n, "ok": True})
        except Exception:
            srcs.append({"st": "ME", "n": 0, "ok": False})
        return {"ok": True, "items": items, "sources": srcs}
    return await cached("boil", 1800, f)

app.mount("/", __import__("starlette.staticfiles", fromlist=["StaticFiles"]).StaticFiles(directory="public", html=True), name="static")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", "8000")))
