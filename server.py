import html as html_mod
import math
import asyncio, time, re, json, xml.etree.ElementTree as ET
from datetime import date, datetime, timezone, timedelta
from email.utils import parsedate_to_datetime
import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
_cache = {}
UA = {"User-Agent": "curl/8.5.0", "Accept": "*/*"}

_locks = {}
async def cached(key, ttl, fn):
    # one fetch at a time per feed, so two panels asking together do not double the API calls
    async with _locks.setdefault(key, asyncio.Lock()):
        return await _cached(key, ttl, fn)

async def _cached(key, ttl, fn):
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
 " cuba":("Cuba",23.1,-82.4,"cuba"),"havana":("Havana",23.14,-82.36,"cuba"),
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
                    # use one common hour for every region, and ignore forecasts that look broken
                    cnt = {}
                    for g in group:
                        d = per.get(g, {}).get("D", {}); f = per.get(g, {}).get("DF", {})
                        for t in d:
                            if t in f: cnt[t] = cnt.get(t, 0) + 1
                    if not cnt: return None
                    need = max(1, int(len(group) * 0.7 + .5)) if len(group) > 3 else len(group)
                    ok_t = [t for t, c in cnt.items() if c >= need] or [max(cnt, key=lambda t: (cnt[t], t))]
                    T = max(ok_t)
                    regs = []; dsum = 0; dgood = 0; fgood = 0
                    for g in group:
                        d = per.get(g, {}).get("D", {}); f = per.get(g, {}).get("DF", {})
                        if T not in d: continue
                        dv = d[T]; fv = f.get(T)
                        good = fv is not None and dv > 0 and 0.5 <= fv / dv <= 2.0
                        regs.append({"id": g, "demand": dv, "forecast": fv if good else None})
                        dsum += dv
                        if good: dgood += dv; fgood += fv
                    if not regs: return None
                    return {"demand": dsum, "forecast": fgood if fgood else None, "ratio": round(dgood / fgood, 3) if fgood else None,
                            "period": T, "regions": regs, "regions_used": sum(1 for r in regs if r["forecast"]), "regions_total": len(group)}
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

# ===================== CONNECTIVITY + SHTF WATCH =====================
import os as _os, statistics as _st
from collections import deque
IODA = "https://api.ioda.inetintel.cc.gatech.edu/v2"
STATES = {"Alabama":("AL","01"),"Alaska":("AK","02"),"Arizona":("AZ","04"),"Arkansas":("AR","05"),"California":("CA","06"),"Colorado":("CO","08"),"Connecticut":("CT","09"),"Delaware":("DE","10"),"District of Columbia":("DC","11"),"Florida":("FL","12"),"Georgia":("GA","13"),"Hawaii":("HI","15"),"Idaho":("ID","16"),"Illinois":("IL","17"),"Indiana":("IN","18"),"Iowa":("IA","19"),"Kansas":("KS","20"),"Kentucky":("KY","21"),"Louisiana":("LA","22"),"Maine":("ME","23"),"Maryland":("MD","24"),"Massachusetts":("MA","25"),"Michigan":("MI","26"),"Minnesota":("MN","27"),"Mississippi":("MS","28"),"Missouri":("MO","29"),"Montana":("MT","30"),"Nebraska":("NE","31"),"Nevada":("NV","32"),"New Hampshire":("NH","33"),"New Jersey":("NJ","34"),"New Mexico":("NM","35"),"New York":("NY","36"),"North Carolina":("NC","37"),"North Dakota":("ND","38"),"Ohio":("OH","39"),"Oklahoma":("OK","40"),"Oregon":("OR","41"),"Pennsylvania":("PA","42"),"Rhode Island":("RI","44"),"South Carolina":("SC","45"),"South Dakota":("SD","46"),"Tennessee":("TN","47"),"Texas":("TX","48"),"Utah":("UT","49"),"Vermont":("VT","50"),"Virginia":("VA","51"),"Washington":("WA","53"),"West Virginia":("WV","54"),"Wisconsin":("WI","55"),"Wyoming":("WY","56")}
WEST = set("WA OR CA NV AZ UT ID MT WY CO NM".split()); OTHER = {"AK", "HI"}
def grid_of(st):
    return "texas" if st == "TX" else "west" if st in WEST else "other" if st in OTHER else "east"
CARRIERS = {"att": ("AT&T", "20057"), "verizon": ("Verizon", "6167"), "tmobile": ("T-Mobile", "21928")}
def lvl_ratio(r):
    return 0 if r is None or r >= .9 else 1 if r >= .75 else 2 if r >= .5 else 3

def ratio_of(series, minbase=0):
    for s in series:
        if s["datasource"] == "ping-slash24":
            v = [a for a in s["values"] if isinstance(a, (int, float))]
            if len(v) < 20: return None
            base = _st.median(v)
            if base < minbase or base <= 0: return None
            return round(v[-1] / base, 3)
    return None

_CONN_FAIL = {"t": 0, "e": ""}
async def conn_refresh():
    async def f():
        now = int(time.time()); fr = now - 7 * 86400
        async with httpx.AsyncClient(timeout=15, follow_redirects=True, headers=UA) as c:
            async def jget(url, **kw):
                last = None
                for i in range(2):
                    try:
                        r = await c.get(url, **kw)
                        if r.status_code == 200: return r.json()
                        last = "HTTP " + str(r.status_code)
                    except Exception as e:
                        last = str(e)[:60]
                    await asyncio.sleep(1 + i)
                raise Exception("IODA unavailable: " + str(last))
            regs = (await jget(IODA + "/entities/query", params={"entityType": "region", "relatedTo": "country/US", "limit": 200}))["data"]
            regs = {x["name"]: x["code"] for x in regs if x["name"] in STATES}
            sem = asyncio.Semaphore(10)
            async def sig(kind, code, minbase=0):
                async with sem:
                    try:
                        j = await jget(f"{IODA}/signals/raw/{kind}/{code}", params={"from": fr, "until": now, "maxPoints": 400})
                        return ratio_of(j["data"][0], minbase)
                    except Exception:
                        return None
            names = list(regs)
            jobs = [sig("region", regs[n]) for n in names]
            for k, (cn, asn) in CARRIERS.items():
                jobs.append(sig("asn", asn))
                jobs += [sig("geoasn", f"{asn}-{regs[n]}", 20) for n in names]
            jobs.append(sig("country", "US"))
            res = await asyncio.gather(*jobs)
            n = len(names); i = n
            states = [{"name": nm, "st": STATES[nm][0], "fips": STATES[nm][1], "net": res[j], "lvl": lvl_ratio(res[j])} for j, nm in enumerate(names)]
            carriers = []
            for k, (cn, asn) in CARRIERS.items():
                nat = res[i]; per = res[i + 1:i + 1 + n]; i += 1 + n
                carriers.append({"key": k, "name": cn, "asn": asn, "national": nat, "lvl": lvl_ratio(nat),
                                 "states": {STATES[names[j]][0]: per[j] for j in range(n)}})
            us = res[i]
            ev = []
            try:
                e = (await jget(IODA + "/outages/events", params={"entityType": "region", "relatedTo": "country/US", "from": now - 86400, "until": now, "limit": 200})).get("data", [])
                for x in e[:40]:
                    en = x.get("entity", {}) if isinstance(x, dict) else {}
                    ev.append({"name": en.get("name", "?"), "start": x.get("start"), "duration": x.get("duration"), "score": x.get("score")})
            except Exception:
                pass
        if not any(x["net"] is not None for x in states): raise Exception("IODA returned no signal data")
        return {"states": states, "carriers": carriers, "us": us, "us_lvl": lvl_ratio(us), "events": ev}
    r = await cached("conn", 540, f)
    if not r.get("ok"): _CONN_FAIL.update({"t": time.time(), "e": r.get("error", "")})
    return r

@app.get("/api/connectivity")
async def connectivity():
    # never make the page wait on the main feed: the background loop fetches it
    if "conn" in _cache and time.time() - _cache["conn"][0] < 1800:
        return _cache["conn"][1]
    return {"ok": False, "error": _CONN_FAIL["e"] or "main feed not ready"}

# ---------- Cloudflare Radar outage list (backup source) ----------
@app.get("/api/outages")
async def radar_outages():
    tok = os.environ.get("CLOUDFLARE_API_TOKEN", "")
    if not tok:
        return {"ok": False, "needs_token": True, "error": "CLOUDFLARE_API_TOKEN not set"}
    async def f():
        async with httpx.AsyncClient(timeout=25, headers={"Authorization": "Bearer " + tok}) as c:
            r = await c.get("https://api.cloudflare.com/client/v4/radar/annotations/outages",
                            params={"location": "US", "dateRange": "7d", "limit": 30})
            if r.status_code != 200: raise Exception("HTTP " + str(r.status_code))
            an = (r.json().get("result") or {}).get("annotations", [])
        out = []
        for a in an:
            o = a.get("outage") or {}
            out.append({"start": a.get("startDate"), "end": a.get("endDate"), "desc": (a.get("description") or "")[:200],
                        "cause": o.get("outageCause"), "type": o.get("outageType"),
                        "asns": [x.get("name") for x in (a.get("asnsDetails") or [])][:3],
                        "ongoing": not a.get("endDate")})
        return {"events": out}
    return await cached("cfradar", 600, f)

# ---------- Carrier traffic from Cloudflare Radar (backup for the measurement feed) ----------
def radar_ratio(result, strict=False):
    ser = None
    for k, v in (result or {}).items():
        if k != "meta" and isinstance(v, dict) and v.get("values"): ser = v; break
    if not ser: return None
    vals = []
    for x in ser["values"]:
        try: vals.append(float(x))
        except Exception: vals.append(None)
    n = len(vals)
    if n < 72: return None
    cur = [v for v in vals[-3:-1] if v is not None]          # skip the newest, partly filled hour
    if not cur: return None
    base = []
    for d in range(1, 7):                                      # same hours on the previous days
        w = [v for v in vals[max(0, n - 3 - 24 * d):n - 1 - 24 * d] if v is not None]
        if w: base.append(sum(w) / len(w))
    if len(base) < 3: return None
    b = _st.median(base)
    if b <= 0: return None
    if strict and len(base) > 1 and _st.pstdev(base) / (sum(base) / len(base)) > 0.35: return None   # too noisy to judge
    return round((sum(cur) / len(cur)) / b, 3)

@app.get("/api/carrier_radar")
async def carrier_radar():
    tok = os.environ.get("CLOUDFLARE_API_TOKEN", "")
    if not tok:
        return {"ok": False, "needs_token": True, "error": "CLOUDFLARE_API_TOKEN not set"}
    async def f():
        out = []; errs = []
        async with httpx.AsyncClient(timeout=30, headers={"Authorization": "Bearer " + tok}) as c:
            for k, (cn, asn) in CARRIERS.items():
                ratio = None
                try:
                    r = await c.get("https://api.cloudflare.com/client/v4/radar/http/timeseries", params={"asn": asn, "dateRange": "7d", "aggInterval": "1h"})
                    if r.status_code != 200: errs.append(f"{cn}: HTTP {r.status_code}")
                    else: ratio = radar_ratio(r.json().get("result"))
                except Exception as e:
                    errs.append(f"{cn}: {str(e)[:50]}")
                out.append({"key": k, "name": cn, "asn": asn, "ratio": ratio, "lvl": lvl_ratio(ratio)})
        if all(x["ratio"] is None for x in out): raise Exception("no Radar data. " + "; ".join(errs)[:100])
        return {"carriers": out}
    return await cached("cfcarriers", 600, f)

# ---------- Diagnostic: which Cloudflare Radar queries work with this token (open it in the browser) ----------
@app.get("/api/radar_probe")
async def radar_probe():
    tok = os.environ.get("CLOUDFLARE_API_TOKEN", "")
    if not tok:
        return {"ok": False, "error": "CLOUDFLARE_API_TOKEN not set"}
    B = "https://api.cloudflare.com/client/v4/radar/"
    tests = [
        ("AT&T traffic, whole US (baseline)", "http/timeseries", {"asn": "20057", "dateRange": "7d", "aggInterval": "1h"}),
        ("Verizon traffic, whole US", "http/timeseries", {"asn": "6167", "dateRange": "7d", "aggInterval": "1h"}),
        ("T-Mobile traffic, whole US", "http/timeseries", {"asn": "21928", "dateRange": "7d", "aggInterval": "1h"}),
        ("All traffic in Kansas (geoId)", "http/timeseries", {"geoId": "4273857", "dateRange": "7d", "aggInterval": "1h"}),
        ("AT&T traffic in Kansas (asn + geoId)", "http/timeseries", {"asn": "20057", "geoId": "4273857", "dateRange": "7d", "aggInterval": "1h"}),
        ("Kansas by location code US-KS", "http/timeseries", {"location": "US-KS", "dateRange": "7d", "aggInterval": "1h"}),
        ("Kansas netflows (geoId)", "netflows/timeseries", {"geoId": "4273857", "dateRange": "7d", "aggInterval": "1h"}),
        ("Search for Kansas", "search/global", {"query": "Kansas", "limit": 5}),
        ("Traffic anomalies, US", "traffic_anomalies", {"location": "US", "dateRange": "7d", "limit": 5}),
    ]
    out = []
    async with httpx.AsyncClient(timeout=30, headers={"Authorization": "Bearer " + tok}) as c:
        for name, ep, prm in tests:
            row = {"test": name}
            try:
                r = await c.get(B + ep, params=prm)
                row["http"] = r.status_code
                j = r.json()
                row["success"] = j.get("success")
                if not j.get("success"):
                    row["errors"] = [str(e.get("message", e))[:120] for e in (j.get("errors") or [])][:2]
                res = j.get("result") or {}
                if ep.endswith("timeseries"):
                    ser = next((v for k, v in res.items() if k != "meta" and isinstance(v, dict) and v.get("values")), None)
                    row["points"] = len(ser["values"]) if ser else 0
                    row["ratio"] = radar_ratio(res)
                elif ep == "search/global":
                    row["found"] = [(x.get("type") if isinstance(x, dict) else "?", str(x)[:80]) for x in (res.get("search") or [])[:5]] if isinstance(res, dict) else str(res)[:150]
                else:
                    row["keys"] = list(res.keys())[:6] if isinstance(res, dict) else str(res)[:100]
            except Exception as e:
                row["exception"] = str(e)[:100]
            out.append(row)
    return {"ok": True, "tests": out}

# ---------- Backup state and carrier map from Cloudflare Radar (used when the main feed is down) ----------
_GEOID = {"Texas": "4736286", "Florida": "4155751"}   # GeoNames ids; the name search missed these two
async def cfconn_refresh():
    tok = os.environ.get("CLOUDFLARE_API_TOKEN", "")
    if not tok:
        return {"ok": False, "needs_token": True, "error": "CLOUDFLARE_API_TOKEN not set"}
    async def f():
        B = "https://api.cloudflare.com/client/v4/radar/"
        sem = asyncio.Semaphore(8)
        async with httpx.AsyncClient(timeout=30, headers={"Authorization": "Bearer " + tok}) as c:
            async def get(ep, prm):
                async with sem:
                    for i in range(3):
                        try:
                            r = await c.get(B + ep, params=prm)
                            if r.status_code == 200: return r.json().get("result")
                            if r.status_code == 429: await asyncio.sleep(2 + 2 * i); continue
                            return None
                        except Exception:
                            await asyncio.sleep(1)
                    return None
            async def geo(nm):
                if nm in _GEOID: return _GEOID[nm]
                res = await get("search/global", {"query": nm, "limit": 8}) or {}
                for x in (res.get("search") or []):
                    if x.get("type") == "adm1" and str(x.get("name", "")) == nm + ", United States":
                        _GEOID[nm] = x.get("code"); return x.get("code")
                return None   # not remembered, so it is looked up again next time
            names = list(STATES)
            gids = await asyncio.gather(*[geo(n) for n in names])
            async def ratio(prm, strict=False):
                r = await get("http/timeseries", {**prm, "dateRange": "7d", "aggInterval": "1h"})
                return radar_ratio(r, strict) if r else None
            jobs = [ratio({"location": "US"})]
            for k, (cn, asn) in CARRIERS.items():
                jobs.append(ratio({"asn": asn}))
            for g in gids: jobs.append(ratio({"geoId": g}) if g else asyncio.sleep(0))
            for k, (cn, asn) in CARRIERS.items():
                for g in gids: jobs.append(ratio({"asn": asn, "geoId": g}, True) if g else asyncio.sleep(0))
            res = await asyncio.gather(*jobs)
        res = [r if isinstance(r, float) else None for r in res]
        us = res[0]; nat = res[1:4]; n = len(names)
        net = res[4:4 + n]; per = res[4 + n:]
        states = [{"name": nm, "st": STATES[nm][0], "fips": STATES[nm][1], "net": net[j], "lvl": lvl_ratio(net[j])} for j, nm in enumerate(names)]
        carriers = []
        for i, (k, (cn, asn)) in enumerate(CARRIERS.items()):
            ps = per[i * n:(i + 1) * n]
            carriers.append({"key": k, "name": cn, "asn": asn, "national": nat[i], "lvl": lvl_ratio(nat[i]), "states": {STATES[names[j]][0]: ps[j] for j in range(n)}})
        if us is None and all(x["net"] is None for x in states): raise Exception("Radar returned no state data")
        return {"states": states, "carriers": carriers, "us": us, "us_lvl": lvl_ratio(us), "events": [], "src": "radar"}
    return await cached("cfconn", 1500, f)

@app.get("/api/connectivity_radar")
async def connectivity_radar():
    if "cfconn" in _cache and time.time() - _cache["cfconn"][0] < 5400:
        return _cache["cfconn"][1]
    return await cfconn_refresh()

# ---------- Outage headlines (Google News, second check) ----------
@app.get("/api/outage_news")
async def outage_news():
    async def f():
        q = '(AT&T OR Verizon OR "T-Mobile" OR "internet" OR "cell service" OR "cellular") (outage OR "service disruption" OR "down for") when:2d'
        out = []
        async with httpx.AsyncClient(timeout=25, follow_redirects=True, headers=BROWSER) as c:
            r = await c.get("https://news.google.com/rss/search", params={"q": q, "hl": "en-US", "gl": "US", "ceid": "US:en"})
            r.raise_for_status()
            root = ET.fromstring(r.text)
            seen = set()
            for it in root.iter("item"):
                src = it.find("source")
                sname = (src.text if src is not None else "") or ""
                title = (it.findtext("title") or "").strip()
                if sname and title.endswith(" - " + sname): title = title[: -len(sname) - 3]
                if not re.search(r"outage|disruption|down|offline|no service", title, re.I): continue
                k = title.lower()[:60]
                if k in seen: continue
                seen.add(k)
                out.append({"title": title, "link": (it.findtext("link") or "").strip(), "source": sname, "date": (it.findtext("pubDate") or "").strip()})
                if len(out) >= 10: break
        return {"items": out}
    return await cached("outnews", 600, f)

# ---------- State cyber emergencies (hand-checked list, plus headlines to spot new ones) ----------
CYBER_CHECKED = "2026-12-25"
CYBER_EMERG = [
  {"st": "KS", "state": "Kansas", "gov": "Laura Kelly", "start": "2026-12-21", "through": "2027-02-03", "home": True,
   "why": "AI-driven attack on the Department of Labor unemployment system. All 105 counties. Personal data of claimants since July 2018 may have been accessed.",
   "term": "extended by the Legislative Coordinating Council",
   "url": "https://kansaspublicradio.org/statehouse-news/2026-12-21/gov-kelly-declares-state-of-emergency-in-response-to-kansas-unemployment-system-cyberattack",
   "src": "Kansas Public Radio"},
  {"st": "MO", "state": "Missouri", "gov": "Mike Kehoe", "start": "2026-12-15", "through": "2027-03-31",
   "why": "Executive Order 26-23: defend state systems against AI-driven attacks. The state reported no recent data breaches.",
   "term": "fixed end date in the order",
   "url": "https://governor.mo.gov/press-releases/archive/governor-kehoe-signs-executive-order-declaring-state-emergency-further", "src": "Missouri Governor"},
  {"st": "MD", "state": "Maryland", "gov": "Wes Moore", "start": "2026-12-11", "through": "2027-01-10", "approx": True,
   "why": "AI-driven incidents, including the unemployment insurance system. National Guard called up.",
   "term": "30 days unless extended",
   "url": "https://governor.maryland.gov/media/1165", "src": "Maryland executive order"},
  {"st": "LA", "state": "Louisiana", "gov": "Jeff Landry", "start": "2023-12-28", "through": "2026-12-25",
   "why": "Standing cybersecurity emergency, renewed about every 30 days. Not tied to the December unemployment attacks.",
   "term": "order JML 26-115; a renewal may not be posted yet",
   "url": "https://doa.louisiana.gov/media/weyddknu/jml-26-115-renewal-of-state-of-emergency-cybersecurity-incidents.docx", "src": "Louisiana executive order"},
]

@app.get("/api/cyber_emergencies")
async def cyber_emergencies():
    today = (datetime.now(timezone.utc) - timedelta(hours=6)).date().isoformat()   # Central time, close enough for dates
    rows = [dict(x, status="past" if today > x["through"] else "last_day" if today == x["through"] else "active") for x in CYBER_EMERG]
    async def f():
        q = 'governor "state of emergency" (cyberattack OR cybersecurity) when:14d'
        async with httpx.AsyncClient(timeout=25, follow_redirects=True, headers=BROWSER) as c:
            r = await c.get("https://news.google.com/rss/search", params={"q": q, "hl": "en-US", "gl": "US", "ceid": "US:en"})
            r.raise_for_status()
        out = []
        for it in ET.fromstring(r.text).iter("item"):
            out.append({"title": (it.findtext("title") or "").strip(), "link": (it.findtext("link") or "").strip(),
                        "date": (it.findtext("pubDate") or "").strip()})
        def when(x):
            try: return parsedate_to_datetime(x["date"])
            except Exception: return datetime(2000, 1, 1, tzinfo=timezone.utc)
        return {"items": sorted(out, key=when, reverse=True)[:8]}
    try: news = (await cached("cyberemerg", 900, f)).get("items", [])
    except Exception: news = []
    return {"ok": True, "checked": CYBER_CHECKED, "rows": rows, "news": news}

# ---------- National alerts: DHS NTAS + FEMA IPAWS ----------
IPAWS_NAMES = {"EAN": "Emergency Action Notification (national)", "NPT": "National Periodic Test", "NIC": "National Information Center",
    "CEM": "Civil Emergency Message", "NUW": "Nuclear Power Plant Warning", "RHW": "Radiological Hazard Warning", "SPW": "Shelter in Place Warning",
    "EVI": "Evacuation Immediate", "LAE": "Local Area Emergency", "LEW": "Law Enforcement Warning", "HMW": "Hazardous Materials Warning",
    "DMO": "Practice/Demo Warning", "RWT": "Required Weekly Test", "RMT": "Required Monthly Test", "ADR": "Administrative Message"}
def ntas_from_feed(text):
    root = ET.fromstring(text.encode())
    if root.tag != "alerts": raise ValueError("not the NTAS feed")
    found, detail = "NONE", ""
    rank = {"NONE": 0, "BULLETIN": 1, "ELEVATED": 2, "IMMINENT": 3}
    for a in root.findall("alert"):
        kind = (a.get("type") or "").lower()
        lv = "IMMINENT" if "imminent" in kind else "ELEVATED" if "elevated" in kind else "BULLETIN"
        if rank[lv] > rank[found]:
            found, detail = lv, " ".join((a.findtext("summary") or "").split())[:200]
    return found, detail

# DHS answers 403 to our host, so .github/workflows/ntas.yml keeps a copy of its feed on the ntas-data branch
NTAS_COPY = "https://raw.githubusercontent.com/gotwilliam/OISAC/ntas-data/"
NTAS_MAX_AGE = 6 * 3600   # an older copy counts as unread, never as "no advisory"

async def ntas_from_copy(c):
    t = await c.get(NTAS_COPY + "fetched.txt", headers=UA); t.raise_for_status()
    at = int(t.text.strip())
    if time.time() - at > NTAS_MAX_AGE: raise ValueError("copy is stale")
    r = await c.get(NTAS_COPY + "feed.xml", headers=UA); r.raise_for_status()
    level, detail = ntas_from_feed(r.text)
    return level, detail, datetime.fromtimestamp(at, timezone.utc).isoformat()

async def natalerts_fetch():
    out = {"ntas": None, "ntas_detail": "", "ipaws": [], "ipaws_ok": False}
    async with httpx.AsyncClient(timeout=25, follow_redirects=True, headers=BROWSER) as c:
        why = []
        for hdr in (BROWSER, UA):  # DHS's own data feed first; it lists the advisories in force
            try:
                r = await c.get("https://www.dhs.gov/ntas/1.1/feed.xml", headers=hdr)
                r.raise_for_status()
                out["ntas"], out["ntas_detail"] = ntas_from_feed(r.text); break
            except Exception as e:
                why.append(f"feed: {getattr(getattr(e, 'response', None), 'status_code', None) or type(e).__name__}")
        if out["ntas"] is None:
            out["ntas_error"] = "; ".join(why); print("NTAS feed failed", out["ntas_error"])
            try:
                out["ntas"], out["ntas_detail"], out["ntas_asof"] = await ntas_from_copy(c)
                out["ntas_via"] = "GitHub copy"
            except Exception as e:
                why.append(f"copy: {getattr(getattr(e, 'response', None), 'status_code', None) or e}")
                out["ntas_error"] = "; ".join(why)
        if out["ntas"] is None: try_page = True
        else: try_page = False
        try:  # the web page is the second way to read it
            if not try_page: raise LookupError
            r = await c.get("https://www.dhs.gov/national-terrorism-advisory-system")
            t = re.sub(r"<[^>]+>", " ", r.text); t = re.sub(r"\s+", " ", t)
            i = t.find("Current Advisories"); seg = t[i:i + 700] if i >= 0 else ""
            if re.search(r"no current advisor", seg, re.I): out["ntas"] = "NONE"
            elif re.search(r"imminent", seg, re.I): out["ntas"] = "IMMINENT"; out["ntas_detail"] = seg[:200]
            elif re.search(r"elevated", seg, re.I): out["ntas"] = "ELEVATED"; out["ntas_detail"] = seg[:200]
            elif re.search(r"bulletin|alert", seg, re.I): out["ntas"] = "BULLETIN"; out["ntas_detail"] = seg[:200]
        except Exception:
            pass
        try:
            r = await c.get("https://apps.fema.gov/IPAWSOPEN_EAS_SERVICE/rest/feed")
            r.raise_for_status()
            root = ET.fromstring(r.text); ns = "{http://www.w3.org/2005/Atom}"
            cut = datetime.now(timezone.utc) - timedelta(hours=24)
            for e in root.iter(ns + "entry"):
                ev = next((x.get("term") for x in e.findall(ns + "category") if x.get("label") == "event"), "")
                fips = [x.get("term") for x in e.findall(ns + "category") if x.get("label") == "statefips"]
                up = e.findtext(ns + "updated") or ""
                try:
                    if datetime.fromisoformat(up.replace("Z", "+00:00")) < cut: continue
                except Exception:
                    pass
                out["ipaws"].append({"event": ev, "name": IPAWS_NAMES.get(ev, ev), "states": fips, "time": up})
            out["ipaws_ok"] = True
        except Exception:
            pass
    return out

@app.get("/api/natalerts")
async def natalerts():
    return await cached("natalerts", 300, natalerts_fetch)

# ---------- CYBER TEMPO: CISA and DHS NTAS only ----------
AI_UPLIFT = 20    # analyst setting: AI shortens attack preparation from weeks or months to minutes or hours
IRAN_UPLIFT = 15  # analyst setting: Iran conflict and Strait of Hormuz disruption
TEMPO_START = date(2026, 10, 1)   # first week of the archive, and the anchor for the 3-week cycles
# Past DHS NTAS advisories since TEMPO_START, so old weeks keep them: (first day, last day, points). None as of 2026-12-25.
NTAS_PERIODS = []
ENERGY = ("siemens", "schneider", "rockwell", "ge ", "general electric", "abb", "hitachi", "honeywell", "mitsubishi", "emerson", "yokogawa", "inductive", "moxa", "sel ", "schweitzer", "advantech", "delta")

async def kev_catalog():
    async def f():
        d = (await get("https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json")).json()
        return {"v": sorted(d["vulnerabilities"], key=lambda x: x["dateAdded"], reverse=True)}
    return (await cached("kevall", 3600, f))["v"]

def tempo_week(v, start, asof, ntas=None, ics=10):
    """One scoring rule for the live number and every past week. ics=10: CISA's industrial-control feed is always full."""
    end = asof.isoformat()
    upto = [x for x in v if x["dateAdded"] <= end]
    recent = [x for x in upto if x["dateAdded"] >= (asof - timedelta(days=7)).isoformat()]
    ransom = sum(1 for x in recent if x.get("knownRansomwareCampaignUse") == "Known")
    ev = [x["vendorProject"] for x in upto[:14] if any(e in (x["vendorProject"] or "").lower() + " " for e in ENERGY)]
    if ntas is None:
        ntas = max([p for a, b, p in NTAS_PERIODS if a <= end and b >= start.isoformat()], default=0)
    parts, pts = [], 0
    if ev: pts += min(30, 10 * len(ev)); parts.append(f"{len(ev)} recently exploited flaws in industrial-control vendors: " + ", ".join(sorted(set(ev))))
    if recent: pts += min(15, len(recent) // 4); parts.append(f"{len(recent)} newly exploited vulnerabilities added by CISA in 7 days")
    if ransom: pts += min(10, 3 * ransom); parts.append(f"{ransom} tied to ransomware")
    if ics: pts += min(10, ics); parts.append(f"{ics} recent CISA industrial-control advisories")
    base = min(100, pts + ntas + IRAN_UPLIFT)
    return {"start": start.isoformat(), "end": (start + timedelta(days=6)).isoformat(), "base": base,
            "index": min(100, base + AI_UPLIFT), "ai": AI_UPLIFT, "flaws": len(recent), "industrial": len(ev), "ransom": ransom,
            "ntas": ntas, "parts": parts, "cycle": (start - TEMPO_START).days // 21 + 1, "live": False}

@app.get("/api/tempo")
async def tempo():
    try:
        v = await kev_catalog()
    except Exception as e:
        return {"ok": False, "error": str(e)[:120]}
    today = datetime.now(timezone.utc).date()
    start = TEMPO_START - timedelta(days=7)   # one extra week so the first logged week has a comparison
    weeks = []
    while start <= today:
        weeks.append(tempo_week(v, start, min(start + timedelta(days=6), today)))
        start += timedelta(days=7)
    try:
        c = (await outlook())["cyber"]   # the current week shows exactly the live number
        if c.get("week"): weeks[-1].update(c["week"], live=True)
    except Exception:
        pass
    for p, w in zip(weeks, weeks[1:]):
        w["change"] = w["index"] - p["index"]
    for w in weeks: w.pop("parts", None)
    return {"ok": True, "weeks": weeks[1:]}

# ---------- TERRORISM RISK: state-sponsored and domestic, two separate ratings (Predictive Planning) ----------
# Counts reported activity. It is NOT a probability of an attack. Point values are judgment settings, untested.
TE_TERMS = ["terror", "ISIS", "Hizballah", "Hamas", "IRGC", "Iranian", "bomb", "militia", "Antifa", "assassinat", "Molotov", "Russian", "Chinese"]
TE_STRIKE = (date(2027, 1, 1), 20)   # state track only: US strikes on Iran resumed; held for 8 weeks
TE_ACTOR = re.compile(r"IRGC|Revolutionary Guard|Government of Iran|Iranian government|on behalf of (?:Iran|Russia)|Iran-(?:backed|aligned)|Kata.ib|Russian intelligence|intelligence services of the Russian|Indian government|government of India|North Korea", re.I)
TE_LETHAL = re.compile(r"terror|assassinat|murder|bomb|kill", re.I)
TE_ACT = re.compile(r"\bbomb|pipe bomb|molotov|firebomb|arson|shoot|assassinat|attack|explosive|terrorism", re.I)
TE_OFF = re.compile(r"cartel|narco|drug|cocaine|fentanyl|money launder|sanctions|fraud|smuggl|export|child|sexual|parents are not|weaponization working|haiti|abbey gate|deport|removal court|forfeiture|cryptocurrency|black.market", re.I)
# Only new arrests and charges count. Sentencings and pleas are about old events.
TE_OLD = re.compile(r"sentenc|plea|convicted|convicts|guilty|verdict", re.I)
TE_OFF_TOPIC = {"Drug Trafficking", "Cybercrime", "Export Control", "Project Safe Childhood", "Elder Justice", "Financial Fraud", "Fraud", "Civil Rights", "False Claims Act"}
# Confirmed attacks and plots, checked by hand. This list does NOT update itself.
TE_CHECKED = "2027-01-01"
TE_EVENTS = [
 {"d": "2026-09-27", "t": ["state"], "text": "Plot against RAF Fairford, a UK base then hosting US bombers. US prosecutors allege an Iran-backed network.", "src": [["US Justice Department", "https://www.justice.gov/opa/pr/three-iranian-backed-operatives-indicted-their-roles-nearly-20-terrorist-attacks-and"], ["AP", "https://apnews.com/article/terror-plots-uk-airbase-bombers-trump-b9c7812aeb1d74a2cfbc4c4df1431095"]]},
 {"d": "2026-10-06", "t": ["domestic"], "text": "FBI arrest in an alleged ISIS-inspired plot to shoot people at the Mall of America, Minnesota.", "src": [["US Justice Department", "https://www.justice.gov/usao-mn/pr/man-arrested-and-charged-role-plotting-conduct-mass-shooting-event-support-isis-mall"], ["ABC News", "https://abcnews.com/US/man-arrested-foiled-mass-shooting-plot-mall-america/story?id=137071078"], ["MPR News", "https://www.mprnews.org/story/2026/10/07/minnesota-counterterrorism-action"]]},
 {"d": "2026-10-20", "t": ["domestic"], "text": "Firebomb thrown at the ICE field office in Atlanta; it did not reach the building.", "src": [["Homeland Security", "https://www.dhs.gov/news/2026/10/22/dhs-issues-statement-after-man-attempts-firebomb-ice-facility-atlanta"]]},
 {"d": "2026-12-11", "t": ["domestic"], "text": "Shooting at a Milwaukee mosque killed a security guard. Police and FBI are investigating it as domestic terrorism.", "src": [["CNN", "https://www.cnn.com/2026/12/13/us/milwaukee-mosque-shooting-david-alston"], ["Democracy Now", "https://www.democracynow.org/2026/12/14/headlines/david_dawud_alston_killed_by_swastika_clad_gunman_in_milwaukee_mosque_shooting"], ["Latin Times", "https://www.latintimes.com/milwaukee-islamic-center-targeted-shooting-602666"]]},
]
TE_WATCH = [   # shown, not scored
 {"d": "2026-10-15", "t": ["domestic"], "text": "School shooting in Bend, Oregon. Possible online extremist ties were investigated; motive not established.", "src": [["CNN", "https://www.cnn.com/2026/10/19/us/bend-oregon-silver-rail-shooting"], ["The Oregonian", "https://www.oregonlive.com/crime/2026/10/fbi-probes-16-year-old-bend-shooters-online-radicalization-apparent-nazi-obsession.html"]]},
 {"d": "2026-11-16", "t": ["state"], "text": "One outlet: CNN reported intelligence that Iran was weighing plans against senior US officials; no specific plot was found.", "src": [["CNN report, via Yahoo", "https://www.yahoo.com/news/politics/articles/inside-trump-administration-security-scramble-050020626.html"]]},
]
TE_AHEAD = {"state": [
  ["+", "US and Israel struck Iran on Jan 1 and Iran said it was retaliating.", "NPR", "https://www.npr.org/2027/01/01/nx-s1-6099077/us-israel-strike-iran"],
  ["+", "FBI told Congress on Nov 18 it monitors Iran's intent to pursue violence inside the US and has disrupted multiple plots.", "FBI", "https://www.fbi.gov/news/speeches-and-testimony/worldwide-threats-to-the-homeland-111826"],
  ["-", "DHS showed no current public terrorism advisory on the evening of Jan 1.", "DHS", "https://www.dhs.gov/national-terrorism-advisory-system"]],
 "domestic": [
  ["+", "One outlet so far: a New Year's threat assessment from the FBI and DHS warned of small groups seeking mass casualty attacks and named retaliation over Iran as a possible threat.", "ABC Morning in America, via Yahoo", "https://www.yahoo.com/news/videos/mamdani-says-1-million-people-135349886.html"],
  ["-", "DHS showed no current public terrorism advisory on the evening of Jan 1.", "DHS", "https://www.dhs.gov/national-terrorism-advisory-system"]]}

def te_classify(x):
    title = html_mod.unescape(x.get("title") or "").strip()
    body = html_mod.unescape(re.sub(r"<[^>]+>", " ", x.get("body") or ""))[:3000]
    topics = {t["name"] for t in x.get("topic") or []}
    tags, notes = set(), []
    if TE_OLD.search(title): return tags, notes, title
    violent_topic = "Domestic Terrorism" in topics
    if TE_ACTOR.search(title + " " + body) and TE_LETHAL.search(title + " " + body) and not topics & {"Cybercrime", "Export Control"} and not re.search(r"sanctions|export|cyber|forfeiture", title, re.I):
        tags.add("state")
        if re.search(r"on American soil|U\.S\. soil|in the United States", title + " " + body, re.I): tags.add("domestic"); notes.append("both")
    if not TE_OFF.search(title) and not topics & TE_OFF_TOPIC and "state" not in tags:
        foreign = re.search(r"\b(ISIS|al-?Qaeda|al-Shabaab|Hamas|Hizballah)\b", title)
        home_plot = re.search(r"(attack|shoot|bomb)\w*[^.]{0,90}\b(in the United States|church|synagogue|mosque|mall|courthouse|military base|New York)\b", body, re.I)
        if violent_topic or (TE_ACT.search(title) and not foreign) or (foreign and home_plot):
            tags.add("domestic")
            if foreign: notes.append("foreign-inspired")
    return tags, notes, title

def te_dedupe(cases):
    out = []
    for c in sorted(cases, key=lambda c: c["d"]):
        w = {t for t in re.findall(r"[a-z]{4,}", c["title"].lower())}
        same = next((o for o in out if abs((date.fromisoformat(c["d"]) - date.fromisoformat(o["d"])).days) <= 3 and len(w & o["w"]) / max(1, min(len(w), len(o["w"]))) >= 0.5), None)
        if same:   # keep one copy, but keep every rating either copy belongs to
            same["t"] = sorted(set(same["t"]) | set(c["t"])); same["notes"] = sorted(set(same["notes"]) | set(c["notes"]))
            continue
        out.append({**c, "w": w})
    for o in out: o.pop("w")
    return out

async def te_cases():
    async def f():
        cut = datetime(2026, 8, 27, tzinfo=timezone.utc).timestamp()
        rows = {}
        async with httpx.AsyncClient(timeout=60, headers=BROWSER) as c:
            async def term(t):
                for page in range(8):
                    r = await c.get("https://www.justice.gov/api/v1/press_releases.json", params={"parameters[title]": t, "sort": "date", "direction": "DESC", "pagesize": 50, "page": page, "fields": "title,date,url,topic,body,uuid"})
                    r.raise_for_status()
                    d = r.json()["results"]
                    for x in d: rows[x["uuid"]] = x
                    if not d or int(d[-1]["date"]) < cut: break
            await asyncio.gather(*[term(t) for t in TE_TERMS])   # any failure means no rating, not a low one
        cases = []
        for x in rows.values():
            if int(x["date"]) < cut: continue
            tags, notes, title = te_classify(x)
            if tags: cases.append({"d": datetime.fromtimestamp(int(x["date"]), timezone.utc).date().isoformat(), "t": sorted(tags), "notes": notes, "title": title, "url": x["url"]})
        return {"cases": te_dedupe(cases), "read": datetime.now(timezone.utc).date().isoformat()}
    return await cached("te_cases", 6 * 3600, f)

def te_score(track, end, cases, ntas):
    lo = (end - timedelta(days=27)).isoformat(); hi = end.isoformat()
    n = sum(1 for c in cases if track in c["t"] and lo <= c["d"] <= hi)
    e = sum(1 for c in TE_EVENTS if track in c["t"] and lo <= c["d"] <= hi)
    if track == "state":
        setting = IRAN_UPLIFT + (TE_STRIKE[1] if TE_STRIKE[0] <= end < TE_STRIKE[0] + timedelta(weeks=8) else 0)
        pts = min(30, 5 * n) + min(30, 15 * e)
    else:
        setting = 0
        pts = min(45, 3 * n) + min(45, 15 * e)
    return {"index": min(100, ntas + setting + pts), "cases": n, "events": e, "setting": setting, "ntas": ntas}

@app.get("/api/terror")
async def terror():
    try:
        d = await te_cases()
    except Exception as e:
        return {"ok": False, "error": type(e).__name__}
    if not d.get("cases"): return {"ok": False, "error": "no cases read"}
    today = datetime.now(timezone.utc).date()
    try:
        nat = await cached("natalerts", 300, natalerts_fetch)
    except Exception:
        nat = {}
    live_ntas = {"IMMINENT": 40, "ELEVATED": 25, "BULLETIN": 15}.get(nat.get("ntas"), 0)
    out = {"ok": True, "checked": d["read"], "events_checked": TE_CHECKED, "ntas": nat.get("ntas"), "stale": bool(d.get("stale")), "tracks": {}}
    for track in ("state", "domestic"):
        weeks, start = [], TEMPO_START - timedelta(days=7)
        while start <= today:
            end = start + timedelta(days=6); asof = min(end, today)
            ntas = max([p for a, b, p in NTAS_PERIODS if a <= asof.isoformat() and b >= start.isoformat()], default=0)
            if end >= today: ntas = max(ntas, live_ntas)
            weeks.append({"start": start.isoformat(), "end": end.isoformat(), "live": end >= today, "cycle": (start - TEMPO_START).days // 21 + 1, **te_score(track, asof, d["cases"], ntas)})
            start += timedelta(days=7)
        for p, w in zip(weeks, weeks[1:]): w["change"] = w["index"] - p["index"]
        ahead = te_score(track, today + timedelta(days=7), d["cases"], live_ntas)["index"]
        pick = lambda L: sorted([x for x in L if track in x["t"] and x["d"] >= "2026-09-01"], key=lambda x: x["d"], reverse=True)
        out["tracks"][track] = {"weeks": weeks[1:], "next_if_quiet": ahead, "ahead": TE_AHEAD[track], "events": pick(TE_EVENTS), "watch": pick(TE_WATCH), "cases": pick(d["cases"])[:40]}
    return out

# ---------- OUTLOOK: 7-day risk of long regional outages ----------
OL_REGIONS = {
    "east": {"name": "Eastern Interconnect", "states": None, "K": 700,
        "pts": [("New York", 40.71, -74.01), ("Boston", 42.36, -71.06), ("Philadelphia", 39.95, -75.17), ("Washington DC", 38.91, -77.04), ("Atlanta", 33.75, -84.39),
                ("Charlotte", 35.23, -80.84), ("Miami", 25.76, -80.19), ("Chicago", 41.88, -87.63), ("Nashville", 36.16, -86.78), ("Cleveland", 41.50, -81.69), ("St. Louis", 38.63, -90.20), ("Minneapolis", 44.98, -93.27)]},
    "west": {"name": "Western Interconnect", "states": None, "K": 300,
        "pts": [("Seattle", 47.61, -122.33), ("Portland", 45.52, -122.68), ("San Francisco", 37.77, -122.42), ("Los Angeles", 34.05, -118.24), ("Phoenix", 33.45, -112.07), ("Salt Lake City", 40.76, -111.89), ("Denver", 39.74, -104.99), ("Las Vegas", 36.17, -115.14)]},
    "texas": {"name": "Texas (ERCOT)", "states": ["TX"], "K": 220,
        "pts": [("Houston", 29.76, -95.37), ("Dallas", 32.78, -96.80), ("Austin", 30.27, -97.74), ("San Antonio", 29.42, -98.49)]},
    "kansas": {"name": "Kansas and neighbors (Derby)", "states": ["KS", "OK", "MO", "NE", "AR", "CO"], "K": 160,
        "pts": [("Wichita", 37.69, -97.34), ("Topeka", 39.05, -95.68), ("Kansas City", 39.10, -94.58), ("Oklahoma City", 35.47, -97.52)]},
}
# alert event: (weight, hazard class)
OL_EVENTS = {"Ice Storm Warning": (5, "winter"), "Blizzard Warning": (4, "winter"), "Extreme Cold Warning": (3, "winter"), "Winter Storm Warning": (3, "winter"),
    "Winter Storm Watch": (2, "winter"), "Extreme Cold Watch": (2, "winter"), "Wind Chill Warning": (2, "winter"), "Ice Storm Watch": (3, "winter"),
    "Hurricane Warning": (5, "tropical"), "Hurricane Watch": (4, "tropical"), "Storm Surge Warning": (4, "tropical"), "Tropical Storm Warning": (3, "tropical"), "Tropical Storm Watch": (2, "tropical"),
    "Excessive Heat Warning": (3, "heat"), "Extreme Heat Warning": (3, "heat"), "Excessive Heat Watch": (2, "heat"), "Extreme Heat Watch": (2, "heat"),
    "High Wind Warning": (2, "wind"), "Extreme Wind Warning": (4, "wind"), "High Wind Watch": (1, "wind"), "Tornado Warning": (1.5, "wind"), "Severe Thunderstorm Warning": (0.5, "wind"), "Red Flag Warning": (1, "wind")}
OL_CLASSES = {"winter": "Winter storm, ice or deep cold", "heat": "Extreme heat and peak demand", "tropical": "Hurricane or tropical storm", "wind": "Damaging wind, derecho or tornado outbreak"}

def ol_period_score(p):
    t = (p.get("detailedForecast") or "").lower(); name = p.get("name", "")
    try: tmp = float(p.get("temperature"))
    except Exception: tmp = None
    if p.get("temperatureUnit") == "C" and tmp is not None: tmp = tmp * 9 / 5 + 32
    day = p.get("isDaytime", True)
    sc = {}
    if re.search(r"freezing rain|ice storm|sleet|glaze|ice accumulation", t): sc["winter"] = max(sc.get("winter", 0), 3.5)
    if re.search(r"blizzard|heavy snow|winter storm|snow accumulation of (\d+ to )?([6-9]|\d\d)", t): sc["winter"] = max(sc.get("winter", 0), 3)
    if tmp is not None and not day:
        if tmp <= 0: sc["winter"] = max(sc.get("winter", 0), 3)
        elif tmp <= 10: sc["winter"] = max(sc.get("winter", 0), 2)
        elif tmp <= 18: sc["winter"] = max(sc.get("winter", 0), 1)
    if tmp is not None and day:
        if tmp >= 105: sc["heat"] = 3
        elif tmp >= 100: sc["heat"] = 1.5
    if "hurricane" in t: sc["tropical"] = 5
    elif "tropical storm" in t: sc["tropical"] = 3
    if re.search(r"damaging wind|high wind|wind gusts as high as (4\d|5\d|6\d|7\d)|derecho", t): sc["wind"] = 2
    if re.search(r"tornado|severe thunderstorm", t): sc["wind"] = max(sc.get("wind", 0), 1)
    return sc

async def ol_forecasts():
    sem = asyncio.Semaphore(6); res = {}
    async with httpx.AsyncClient(timeout=25, follow_redirects=True, headers={"User-Agent": "oisac-monitor (gotwilliam@gmail.com)", "Accept": "application/geo+json"}) as c:
        async def one(rk, nm, la, lo):
            async with sem:
                for _ in range(2):
                    try:
                        p = (await c.get(f"https://api.weather.gov/points/{la},{lo}")).json()["properties"]["forecast"]
                        per = (await c.get(p)).json()["properties"]["periods"][:14]
                        res[(rk, nm)] = per; return
                    except Exception:
                        await asyncio.sleep(1)
        await asyncio.gather(*[one(rk, nm, la, lo) for rk, r in OL_REGIONS.items() for (nm, la, lo) in r["pts"]])
    return res

async def outlook_fetch():
    # 1) active NWS alerts by region and hazard class
    async with httpx.AsyncClient(timeout=40, follow_redirects=True, headers={"User-Agent": "oisac-monitor (gotwilliam@gmail.com)"}) as c:
        al = (await c.get("https://api.weather.gov/alerts/active", params={"status": "actual", "message_type": "alert,update"})).json().get("features", [])
    stset = {v[0] for v in STATES.values()}
    wx = {rk: {"winter": 0.0, "heat": 0.0, "tropical": 0.0, "wind": 0.0, "events": {}} for rk in OL_REGIONS}
    def regs_of(st):
        out = []
        g = grid_of(st)
        if g in ("east", "west", "texas"): out.append(g)
        if st in OL_REGIONS["kansas"]["states"]: out.append("kansas")
        return out
    for f in al:
        p = f.get("properties", {}); ev = p.get("event", "")
        if ev not in OL_EVENTS: continue
        w, cl = OL_EVENTS[ev]
        zones = [u for u in ((p.get("geocode") or {}).get("UGC") or []) if u[:2] in stset]
        for u in zones:
            for rk in regs_of(u[:2]):
                wx[rk][cl] += w; wx[rk]["events"][ev] = wx[rk]["events"].get(ev, 0) + 1
    # 2) forecast scan
    fc = await ol_forecasts()
    fr = {rk: {"anchors": [], "drivers": [], "cls": {k: 0.0 for k in OL_CLASSES}, "lead": {}} for rk in OL_REGIONS}
    now_dt = datetime.now(timezone.utc)
    for (rk, nm), per in fc.items():
        best = 0.0; days = {}; topcl = None; topday = None
        for i, p in enumerate(per):
            sc = ol_period_score(p)
            for cl, v in sc.items():
                fr[rk]["cls"][cl] = max(fr[rk]["cls"][cl], min(v, 5) / 5)
                if v >= 2:
                    try:
                        hrs = max(0.0, (datetime.fromisoformat(p["startTime"]).astimezone(timezone.utc) - now_dt).total_seconds() / 3600)
                        cur = fr[rk]["lead"].get(cl)
                        if cur is None or hrs < cur["hours"]: fr[rk]["lead"][cl] = {"hours": round(hrs, 1), "where": nm, "when": p.get("name")}
                    except Exception: pass
                if v >= 2: days.setdefault(i // 2, set()).add(cl)
                if v > best: best, topcl, topday = v, cl, p.get("name")
        risk = min(1.0, (best + 0.75 * max(0, len(days) - 1)) / 6)
        fr[rk]["anchors"].append(risk)
        if best >= 2: fr[rk]["drivers"].append({"city": nm, "hazard": OL_CLASSES.get(topcl, topcl), "when": topday, "days": len(days), "score": round(best, 1)})
    # 3) grid stress from current watch tripwires
    tl = {t["key"]: t["lvl"] for t in WATCH.get("trips", [])}
    gl = {"east": max(tl.get("east_pct", 0), tl.get("east_states", 0), tl.get("east_cascade", 0)),
          "west": max(tl.get("west_pct", 0), tl.get("west_states", 0), tl.get("west_cascade", 0)),
          "texas": max(tl.get("tx_pct", 0), tl.get("tx_head", 0), tl.get("tx_freq", 0)),
          "kansas": max(tl.get("ks_pct", 0), tl.get("sedg", 0), tl.get("region_states", 0))}
    # 4) cyber tempo (national): CISA and DHS NTAS
    nt = None
    try:
        nt = (await natalerts()).get("ntas")
    except Exception:
        pass
    npts = 60 if nt == "IMMINENT" else 30 if nt in ("ELEVATED", "BULLETIN") else 0
    try: n_ics = len((await ics()).get("items", []))
    except Exception: n_ics = 0
    try: v = await kev_catalog()
    except Exception: v = []
    today = datetime.now(timezone.utc).date()
    wk = tempo_week(v, TEMPO_START + timedelta(days=(today - TEMPO_START).days // 7 * 7), today, npts, n_ics)
    cy, cy_base, cy_f = wk["index"], wk["base"], wk.pop("parts")
    if not v: cy_f.insert(0, "CISA catalog not answering right now, so the number reads low"); wk = None
    cy_f.append("DHS NTAS advisory in force" if npts else "DHS NTAS: status could not be read, so it is not counted" if nt is None else "DHS NTAS: no current advisory")
    cy_f.append(f"Analyst setting: +{IRAN_UPLIFT} while the Iran conflict and Strait of Hormuz disruption continue (edit in server.py)")
    cy_f.append(f"Analyst setting: +{AI_UPLIFT} for AI-enabled attacks (edit AI_UPLIFT in server.py)")
    # 5) combine
    out = {}
    for rk, r in OL_REGIONS.items():
        w = wx[rk]
        cls_now = {k: round(100 * (1 - math.exp(-w[k] / r["K"])), 1) for k in OL_CLASSES}
        an = fr[rk]["anchors"]
        fidx = round(100 * (0.6 * (sum(an) / len(an)) + 0.4 * max(an)), 1) if an else None
        wnow = max(cls_now.values())
        weather = max(wnow, fidx or 0)
        gs = [0, 25, 60, 100][gl[rk]]
        score = 0.50 * weather + 0.30 * gs + 0.20 * cy
        if weather >= 50 and gs >= 25: score += 15
        score = round(min(100, score), 1)
        band = "LOW" if score < 20 else "GUARDED" if score < 40 else "ELEVATED" if score < 60 else "HIGH" if score < 80 else "SEVERE"
        out[rk] = {"name": r["name"], "score": score, "band": band, "weather_now": round(wnow, 1), "weather_forecast": fidx, "grid_stress": gs, "cyber": cy,
                   "classes_now": cls_now, "classes_forecast": {k: round(v * 100) for k, v in fr[rk]["cls"].items()},
                   "events": dict(sorted(wx[rk]["events"].items(), key=lambda x: -x[1])[:6]), "drivers": sorted(fr[rk]["drivers"], key=lambda d: -d["score"])[:5],
                   "anchors": len(an), "anchors_expected": len(r["pts"]), "lead": fr[rk]["lead"]}
    return {"regions": out, "cyber": {"index": cy, "base": cy_base, "ai_uplift": AI_UPLIFT, "factors": cy_f, "week": wk}, "alerts_scanned": len(al), "forecast_points": len(fc)}

@app.get("/api/outlook")
async def outlook():
    return await cached("outlook", 3600, outlook_fetch)

# ---------- SHTF watch ----------
HIST = deque(maxlen=288)   # 24 hours of 5-minute samples
# If a Render persistent disk is mounted (default /var/data), chart history survives restarts and deploys
DATA_DIR = _os.environ.get("DATA_DIR", "/var/data")
HFILE = _os.path.join(DATA_DIR, "outage_history.json") if _os.path.isdir(DATA_DIR) and _os.access(DATA_DIR, _os.W_OK) else None

def hist_load():
    try:
        for h in json.load(open(HFILE)):
            if h["t"] > time.time() - 86400: HIST.append(h)
    except Exception:
        pass

def hist_save():
    if not HFILE: return
    try:
        with open(HFILE + ".tmp", "w") as f: json.dump(list(HIST), f)
        _os.replace(HFILE + ".tmp", HFILE)
    except Exception as e:
        print("history save failed", type(e).__name__)

if HFILE: hist_load()
# remembers that an alarm went out, so the all-clear still sends after a gradual step down or a restart
AFILE = _os.path.join(_os.path.dirname(HFILE), "alarm_open") if HFILE else None
ALARM = {"open": bool(AFILE and _os.path.exists(AFILE))}
def alarm_set(on):
    ALARM["open"] = on
    if not AFILE: return
    try:
        if on: open(AFILE, "w").close()
        elif _os.path.exists(AFILE): _os.remove(AFILE)
    except Exception as e:
        print("alarm flag save failed", type(e).__name__)
WATCH = {"trips": [], "level": 0, "updated": None, "sent": 0, "notes": []}
SENT = {}      # tripwire key -> (level, time)
DAY = {"d": "", "n": 0}
LVN = ["NORMAL", "WATCH", "WARNING", "SHTF"]
CFG = lambda k, d: type(d)(_os.environ.get(k, d))

def bump(v, lo, mid, hi):
    return 3 if v >= hi else 2 if v >= mid else 1 if v >= lo else 0

async def compute_watch():
    trips = []
    def T(key, domain, name, lvl, detail):
        trips.append({"key": key, "domain": domain, "name": name, "lvl": lvl, "detail": detail})
    async with httpx.AsyncClient(timeout=30, follow_redirects=True, headers=UA) as c:
        st = (await c.get("https://poweroutmap.com/api/v1/outages/states")).json()["data"]
        S = {x["state"]: x for x in st}
        sedg = None
        try:
            cs = (await c.get("https://poweroutmap.com/api/v1/outages/counties", params={"limit": 500, "state": "KS"})).json().get("data", [])
            sedg = next((x for x in cs if x["fips"] == "20173"), None)
        except Exception:
            pass
        wx = []
        try:
            wx = (await c.get("https://api.weather.gov/alerts/active", params={"point": "37.5455,-97.2689"}, headers={"User-Agent": "oisac-monitor"})).json().get("features", [])
        except Exception:
            pass
    agg = {g: {"out": 0, "tot": 0, "n3": 0, "states": []} for g in ("east", "west", "texas", "other")}
    for s, x in S.items():
        a = agg[grid_of(s)]; a["out"] += x["customers_out"]; a["tot"] += x["customers"]
        if x["share_out"] >= .03: a["n3"] += 1; a["states"].append(s)
    if not HIST or time.time() - HIST[-1]["t"] > 120:
        HIST.append({"t": int(time.time()), **{g: agg[g]["out"] for g in agg}})
        hist_save()
    def growth(g, mins):
        cut = time.time() - mins * 60
        old = [h for h in HIST if h["t"] <= cut + 150]
        return agg[g]["out"] - old[-1][g] if old else 0
    for g, label in (("east", "Eastern Interconnect"), ("west", "Western Interconnect")):
        a = agg[g]; pct = a["out"] / a["tot"] * 100 if a["tot"] else 0
        T(g + "_pct", "power", f"{label}: share of customers without power", bump(pct, 1.5, 3, 6), f"{pct:.2f}% ({a['out']:,} of {a['tot']:,} customers)")
        T(g + "_states", "power", f"{label}: states with 3%+ out", bump(a["n3"], 2, 3, 6), f"{a['n3']} states" + (": " + ", ".join(a["states"]) if a["states"] else ""))
        gr = growth(g, 30)
        T(g + "_cascade", "cascade", f"{label}: outage growth in 30 minutes (cascade signature)", bump(gr, 150000, 400000, 1500000), f"{gr:+,} customers in the last 30 minutes" if len(HIST) > 3 else "building history (needs about 30 minutes of samples)")
    try:
        gd = await grid()
        tx = gd.get("texas") or {}
        if tx.get("demand") and tx.get("capacity"):
            head = (tx["capacity"] - tx["demand"]) / tx["capacity"] * 100
            T("tx_head", "power", "Texas (ERCOT): reserve headroom", 3 if head < 3 else 2 if head < 8 else 1 if head < 15 else 0, f"{head:.0f}% headroom, frequency {tx.get('freq')} Hz")
            try:
                fq = float(tx.get("freq"))
                T("tx_freq", "cascade", "Texas (ERCOT): grid frequency", 3 if abs(fq - 60) >= .5 else 2 if abs(fq - 60) >= .2 else 1 if abs(fq - 60) >= .1 else 0, f"{fq} Hz (normal is 60.00)")
            except Exception:
                pass
    except Exception:
        pass
    tx = agg["texas"]; tp = tx["out"] / tx["tot"] * 100 if tx["tot"] else 0
    T("tx_pct", "power", "Texas: customers without power", bump(tp, 1.5, 3, 6), f"{tp:.2f}% ({tx['out']:,})")
    ks = S.get("KS")
    if ks:
        T("ks_pct", "home", "Kansas: customers without power", bump(ks["share_out"] * 100, 2, 5, 15), f"{ks['share_out']*100:.2f}% ({ks['customers_out']:,})")
    if sedg:
        T("sedg", "home", "Sedgwick County (Derby): customers without power", bump(sedg["share_out"] * 100, 5, 15, 40), f"{sedg['share_out']*100:.2f}% ({sedg['customers_out']:,})")
    nb = [S[s] for s in ("KS", "OK", "MO", "NE", "AR", "CO") if s in S]
    n3 = sum(1 for x in nb if x["share_out"] >= .03)
    T("region_states", "home", "Kansas and neighbors (OK MO NE AR CO): states with 3%+ out", 3 if n3 >= 4 else 2 if n3 >= 2 else 1 if n3 >= 1 else 0, f"{n3} of {len(nb)} states")
    sev = 0; hl = []
    for f in wx:
        p = f.get("properties", {}); ev = p.get("event", ""); sv = p.get("severity", "")
        lv = 2 if sv == "Extreme" or ev in ("Tornado Warning", "Ice Storm Warning", "Blizzard Warning", "Extreme Cold Warning") else 1 if sv in ("Severe",) or "Warning" in ev else 0
        if lv: hl.append(ev)
        sev = max(sev, lv)
    T("wx", "home", "Derby, KS: severe weather alerts (NWS)", sev, ", ".join(sorted(set(hl))) or "no warnings")
    try:
        if "conn" in _cache: cn = _cache["conn"][1]
        else:
            asyncio.create_task(connectivity()); cn = {"ok": False}
        if cn.get("ok"):
            ksn = next((s for s in cn["states"] if s["st"] == "KS"), None)
            if ksn and ksn["net"] is not None:
                T("ks_net", "connectivity", "Kansas internet reachability vs 7-day normal", ksn["lvl"], f"{ksn['net']*100:.0f}% of normal")
            for cr in cn["carriers"]:
                if cr["national"] is not None:
                    T("cell_" + cr["key"], "connectivity", f"{cr['name']} network reachability (national)", cr["lvl"], f"{cr['national']*100:.0f}% of normal")
            bad = sum(1 for s in cn["states"] if s["lvl"] >= 2)
            T("net_states", "connectivity", "States with major internet loss", 3 if bad >= 8 else 2 if bad >= 3 else 1 if bad >= 1 else 0, f"{bad} states below 75% of normal")
    except Exception:
        pass
    # national alerts (DHS NTAS + FEMA IPAWS)
    try:
        na = await natalerts()
        if na.get("ok", True) and isinstance(na, dict):
            nd = na.get("data", na)
            nt = nd.get("ntas")
            T("ntas", "national", "DHS National Terrorism Advisory System (NTAS)", 3 if nt == "IMMINENT" else 2 if nt in ("ELEVATED", "BULLETIN") else 0,
              {"NONE": "no current advisory", None: "status could not be read"}.get(nt, (nt or "") + " " + nd.get("ntas_detail", "")[:120]))
            if nt is None: trips[-1]["nodata"] = True
            if nd.get("ipaws_ok"):
                ip = nd["ipaws"]
                ean = [x for x in ip if x["event"] == "EAN"]
                haz = [x for x in ip if x["event"] in ("NUW", "RHW", "CEM")]
                T("ipaws_ean", "national", "FEMA IPAWS: Emergency Action Notification (national alert)", 3 if ean else 0,
                  f"{len(ean)} in last 24 h" if ean else "none in last 24 h")
                T("ipaws_haz", "national", "FEMA IPAWS: nuclear, radiological or civil emergency alerts", 2 if haz else 0,
                  ", ".join(sorted({x["name"] for x in haz})) if haz else "none in last 24 h")
                real = [x for x in ip if x["event"] not in ("RWT", "RMT", "DMO", "NPT", "NIC", "ADR")]
                T("ipaws_all", "national", "FEMA IPAWS: all non-test alerts, last 24 h", 0, f"{len(real)} alerts (tests excluded)")
    except Exception:
        pass
    # composite
    # internet/cell tripwires are display-only: they never move the overall level or send alerts
    ct = [t for t in trips if t["domain"] != "connectivity"]
    mx = max([t["lvl"] for t in ct] or [0])
    doms = {t["domain"] for t in ct if t["lvl"] >= 2}
    comp = 3 if mx >= 3 else 2 if mx >= 2 else max(mx, 1 if len([t for t in ct if t["lvl"] >= 1]) >= 3 else mx)
    if len(doms) >= 3: comp = max(comp, 3)
    elif len(doms) >= 2: comp = max(comp, 2)
    return trips, comp

async def ntfy(title, body, prio=3, tags="warning"):
    topic = _os.environ.get("NTFY_TOPIC", "").strip()
    if not topic: return False
    try:
        async with httpx.AsyncClient(timeout=15) as c:
            r = await c.post("https://ntfy.sh/" + topic, content=body.encode("utf-8"), headers={"Title": title, "Priority": str(prio), "Tags": tags})
            return r.status_code < 300
    except Exception:
        return False

_WLOCK = asyncio.Lock()
async def watch_once():
    async with _WLOCK:
        trips, comp = await compute_watch()
        prev = WATCH["level"]
        WATCH.update({"trips": trips, "level": comp, "updated": datetime.now(timezone.utc).isoformat()})
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        if DAY["d"] != today: DAY.update({"d": today, "n": 0})
        cap = CFG("ALERT_DAILY_CAP", 10)
        fired = []
        minl = CFG("ALERT_MIN_LEVEL", 3)   # default: phone alert only for a major failure (SHTF level)
        for t in [x for x in trips if x["domain"] != "connectivity"]:
            if t["lvl"] < 2: SENT.pop(t["key"], None); continue
            last = SENT.get(t["key"])
            if last and last[0] >= t["lvl"] and time.time() - last[1] < 10800: continue
            SENT[t["key"]] = (t["lvl"], time.time()); fired.append(t)
        if comp >= minl and (fired or comp > prev):
            if DAY["n"] < cap or comp >= 3:
                lines = [f"{LVN[t['lvl']]}: {t['name']} - {t['detail']}" for t in sorted(fired or [x for x in trips if x["lvl"] >= 2 and x["domain"] != "connectivity"], key=lambda x: -x["lvl"])[:6]]
                ok = await ntfy(f"OISAC {LVN[comp]}", "\n".join(lines) or "Level rose", 5 if comp >= 3 else 4, "rotating_light" if comp >= 3 else "warning")
                if ok: DAY["n"] += 1; WATCH["sent"] += 1; alarm_set(True)
        elif comp == 0 and ALARM["open"]:
            # flag stays set if the send fails, so the next check tries again
            if await ntfy("OISAC back to NORMAL", "All tripwires have cleared.", 3, "white_check_mark"): WATCH["sent"] += 1; alarm_set(False)

async def watch_loop():
    await asyncio.sleep(15)
    while True:
        try: await watch_once()
        except Exception as e: WATCH["notes"] = [str(e)[:120]]
        try: await outlook()
        except Exception: pass
        try: await fortress_alert()
        except Exception: pass
        await asyncio.sleep(300)


# ---------- Automatic new-conflict detection ----------
# A country is added when 3+ outlets, or one government source, name it in a military-action headline
# and it is not already covered by the curated list (conflicts.js).
AC_ACT = re.compile(r"\b(air ?strikes?|military (strikes?|operation|action)|(precision|missile|drone|naval) (strikes?|attacks?)|strikes (on|against)|(launch(es|ed)?|carr(y|ies|ied) out) (a )?(\w+ )?strikes?|bombs|bombed|bombing (of|campaign)|invade[sd]?|invasion|shelling|shelled|declares? war|state of war|cross[- ]border (attack|raid|fire)|armed clashes|military coup|coup attempt)\b", re.I)
AC_SKIP = re.compile(r"\b(anniversary|tariffs?|trade war|earthquake|quake|storm|lightning|workers?|union|rail|court|trial|inquiry|sentenced|drills?|exercises?|war games|years? (ago|after|since)|memorial|film|movie)\b", re.I)
AC_US = re.compile(r"\b(U\.S\.|US|USA|United States|American?|Americans|Pentagon|Trump|CENTCOM|SOUTHCOM|AFRICOM)(?![\w])")
# countries the curated list already follows
AC_COVERED = {"UA", "RU", "IR", "IL", "PS", "LB", "SD", "SS", "YE", "MM", "CD", "ML", "BF", "NE", "ET", "SO", "NG", "HT", "MX", "SY", "PK", "AF", "TW", "CN-TW", "KP", "VE", "CO", "IQ", "LY", "MZ", "KH", "TH", "AM", "AZ", "CU", "US"}
AC_ALIAS = {"UK": "GB", "Britain": "GB", "UAE": "AE", "Ivory Coast": "CI", "Greenlandic": "GL", "Panamanian": "PA", "Jordanian": "JO", "Iranian": "IR", "Polish": "PL"}
AC_FILE = _os.path.join(_os.path.dirname(HFILE), "auto_conflicts.json") if HFILE else None
AC = {}
_AC_C = []
def ac_countries():
    if not _AC_C:
        for f in json.load(open("public/borders.geojson"))["features"]:
            iso, nm = f["properties"]["iso"], f["properties"]["name"]
            if iso == "-99": continue
            g = f["geometry"]
            ring = max((pl[0] for pl in ([g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"])), key=len)
            ll = [round(sum(p[1] for p in ring) / len(ring), 2), round(sum(p[0] for p in ring) / len(ring), 2)]
            _AC_C.append((re.compile(r"\b" + re.escape(nm) + r"\b"), iso, nm, ll))
        by = {c[1]: c for c in _AC_C}
        for a, iso in AC_ALIAS.items():
            if iso in by: _AC_C.append((re.compile(r"\b" + a + r"\b"), iso, by[iso][2], by[iso][3]))
    return _AC_C

def ac_detect(items, now):
    """items: news clusters from /api/news. Returns {iso: entry} for countries meeting the source rule."""
    hits = {}
    for c in items:
        for x in c["sources"]:
            t = x["title"]
            if x["ts"] < now - 72 * 3600 or not AC_ACT.search(t) or AC_SKIP.search(t): continue
            for rx, iso, nm, ll in ac_countries():
                if iso in AC_COVERED or not rx.search(t): continue
                h = hits.setdefault(iso, {"name": nm, "ll": ll, "src": {}, "gov": False, "us": False, "last": 0})
                if x["name"] not in h["src"] or x["ts"] > h["src"][x["name"]]["ts"]: h["src"][x["name"]] = x
                h["gov"] = h["gov"] or x["name"] in GOV_FEEDS
                h["us"] = h["us"] or bool(AC_US.search(t))
                h["last"] = max(h["last"], x["ts"])
    return {k: v for k, v in hits.items() if v["gov"] or len(v["src"]) >= 3}

def ac_merge(found, now):
    for iso, h in found.items():
        src = sorted(h["src"].values(), key=lambda x: -x["ts"])
        old = AC.get(iso, {})
        AC[iso] = {"iso": iso, "name": h["name"], "ll": h["ll"], "us": h["us"] or old.get("us", False),
                   "since": old.get("since", now), "last": max(h["last"], old.get("last", 0)), "n": len(src), "gov": h["gov"],
                   "title": src[0]["title"], "src": [{"name": x["name"], "url": x["url"]} for x in src[:4]]}
    for k in [k for k, v in AC.items() if v["last"] < now - 30 * 86400 or k in AC_COVERED]:
        del AC[k]

if AC_FILE:
    try: AC.update(json.load(open(AC_FILE)))
    except Exception: pass

@app.get("/api/conflicts_auto")
async def conflicts_auto():
    d = await news()
    now = time.time()
    ac_merge(ac_detect(d.get("items", []), now), now)
    if AC_FILE:
        try:
            with open(AC_FILE, "w") as f: json.dump(AC, f)
        except Exception as e:
            print("auto conflicts save failed", type(e).__name__)
    return {"ok": bool(d.get("feeds_ok")), "checked": now, "items": sorted(AC.values(), key=lambda v: (not v["us"], -v["last"]))}

# ---------- Blind Eye: automatic reports of Christians killed ----------
# Headlines from Christian, persecution-monitoring, general and government feeds. Not reviewed by a person.
# VERIFIED needs 3+ outlets or a government source. If no specialist feed answers, the panel shows NO DATA.
CK_FEEDS = {
 "Morning Star News": "https://morningstarnews.org/feed/", "Christian Post": "https://www.christianpost.com/rss",
 "Vatican News": "https://www.vaticannews.va/en.rss.xml", "EWTN News": "https://www.ewtnnews.com/rss",
 "TruthNigeria": "https://truthnigeria.com/feed/"}
CK_KILL = re.compile(r"\b(kill(s|ed|ing|ings)?|behead(s|ed|ing|ings)?|massacred?s?|slaughter(s|ed|ing)?|murder(s|ed|ing)?|shot dead|hacked to death|burn(ed|t) alive|executed|martyred)\b", re.I)
CK_CHR = re.compile(r"\b(christians?|church(es)?|pastors?|priests?|bishops?|catholics?|anglicans?|evangelicals?|worshipp?ers?|seminarians?|catechists?|nuns?|missionar(y|ies))\b", re.I)
CK_SKIP = re.compile(r"\b(anniversary|beatifi\w*|canoni[sz]\w*|centur(y|ies)|years? (ago|after|since|later)|(18|19)\d\d|memorial|commemorat\w*|film|movie|book|opinion|stampede|crush|crash|collapse|flood|earthquake|sentenced|convicted|verdict|abortion|worldwide|in 20\d\d|New Year.?s message)\b", re.I)
CK_PLACE = {"NG": r"Nigerian?|Benue|Plateau State|Kaduna|Nasarawa|Taraba|Adamawa|Borno|Zamfara|Kwara|Enugu",
            "CD": r"DR ?Congo|DRC|Congo(lese)?|Ituri|North Kivu", "MZ": r"Mozambi(que|can)|Cabo Delgado|Niassa",
            "SD": r"Sudan(ese)?", "SY": r"Syrian?|Damascus", "PK": r"Pakistani?", "IN": r"India",
            "BF": r"Burkina", "ML": r"Mali", "SO": r"Somalia", "ET": r"Ethiopian?"}
CK_PLACE = {k: re.compile(r"\b(" + v + r")\b") for k, v in CK_PLACE.items()}
CK_FILE = _os.path.join(_os.path.dirname(HFILE), "christian_reports.json") if HFILE else None
CK = []   # raw matching headlines, kept 30 days
if CK_FILE:
    try: CK.extend(json.load(open(CK_FILE)))
    except Exception: pass

def ck_place(title, body):
    for text in (title, body):
        best = None
        for iso, rx in CK_PLACE.items():
            m = rx.search(text)
            if m and (best is None or m.start() < best[0]): best = (m.start(), iso)
        for rx, iso, nm, ll in ac_countries():
            m = rx.search(text)
            if m and iso != "US" and (best is None or m.start() < best[0]): best = (m.start(), iso)
        if best:
            return next((c[2] for c in ac_countries() if c[1] == best[1]), best[1])
    return ""

def ck_parse(xml, name, gov, now):
    out = []
    try: root = ET.fromstring(xml.lstrip())
    except Exception: return None
    A = "{http://www.w3.org/2005/Atom}"
    for it in list(root.iter("item")) + list(root.iter(A + "entry")):
        clean = lambda *tags: next((html_mod.unescape(re.sub(r"<[^>]+>", " ", e.text)).strip() for t in tags for e in [it.find(t)] if e is not None and e.text), "")
        title = clean("title", A + "title"); body = clean("description", A + "summary")[:600]
        le = it.find(A + "link")
        url = clean("link") or (le.get("href", "") if le is not None else "")
        d = clean("pubDate", A + "updated", A + "published")
        try:
            try: dt = parsedate_to_datetime(d)
            except Exception: dt = datetime.fromisoformat(d.replace("Z", "+00:00"))
            ts = (dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)).timestamp()
        except Exception:
            continue
        if ts < now - 30 * 86400 or not url.startswith("http"): continue
        if not CK_KILL.search(title) or not CK_CHR.search(title + " " + body) or CK_SKIP.search(title): continue
        out.append({"src": name, "gov": gov, "title": title, "url": url, "ts": ts, "place": ck_place(title, body)})
    return out

def ck_group(items):
    """Join headlines about the same attack: same country, within 4 days, and shared distinctive words."""
    common = {"christians", "christian", "killed", "kill", "kills", "killing", "killings", "church", "attack", "attacks", "nigeria", "nigerian", "gunmen", "fulani", "militants", "pastor", "priest", "village", "dead"}
    groups = []
    for i in sorted(items, key=lambda x: -x["ts"]):
        tk = toks(i["title"]) | set(re.findall(r"\b\d{1,4}\b", i["title"]))
        for g in groups:
            if g["place"] == i["place"] and abs(g["ts"] - i["ts"]) <= 4 * 86400:
                same = tk & g["tk"]
                if len(same - common) >= 2 or (same - common and len(same) >= 4):
                    g["items"].append(i); break
        else:
            groups.append({"place": i["place"], "ts": i["ts"], "tk": tk, "items": [i]})
    out = []
    for g in groups:
        src = {}
        for x in g["items"]: src.setdefault(x["src"], x)
        gov = any(x["gov"] for x in g["items"])
        out.append({"title": g["items"][0]["title"], "ts": g["ts"], "place": g["place"], "n": len(src), "gov": gov,
                    "verified": gov or len(src) >= 3, "src": [{"name": k, "url": v["url"]} for k, v in src.items()]})
    return out

@app.get("/api/christian_reports")
async def christian_reports():
    async def f():
        now = time.time()
        feeds = [(n, u, False) for n, u in {**CK_FEEDS, **NEWS_FEEDS}.items()] + [(n, u, True) for n, u in GOV_FEEDS.items()]
        async def one(n, u, gov):
            try:
                async with httpx.AsyncClient(timeout=25, follow_redirects=True, headers=BROWSER) as c:
                    r = await c.get(u); r.raise_for_status()
                return ck_parse(r.text, n, gov, now)
            except Exception:
                return None
        res = await asyncio.gather(*[one(*x) for x in feeds])
        failed = [x[0] for x, r in zip(feeds, res) if r is None]
        if all(n in failed for n in CK_FEEDS): raise RuntimeError("no specialist feed answered")
        have = {x["url"]: x for x in CK}
        for r in res:
            for x in r or []: have[x["url"]] = x
        CK[:] = [x for x in have.values() if x["ts"] >= now - 30 * 86400]
        if CK_FILE:
            try:
                with open(CK_FILE, "w") as fh: json.dump(CK, fh)
            except Exception as e:
                print("christian reports save failed", type(e).__name__)
        return {"items": ck_group(CK)[:60], "answered": len(feeds) - len(failed), "total": len(feeds), "failed": failed, "checked": now}
    d = await cached("christian_reports", 900, f)
    # a copy that could not be refreshed for 3 hours is not trusted
    if d.get("stale") and time.time() - d.get("checked", 0) > 3 * 3600: return {"ok": False, "error": "check is out of date"}
    return d

# ---------- Combat maps: automatic strike markers ----------
# A city shows only when 2+ outlets (or a government source) report it being hit in the last 48 hours.
# Read from headlines and article text by pattern matching; not reviewed by a person.
ST_CITIES = {
 "iran": "Tehran:35.69,51.39|Mashhad:36.30,59.60|Isfahan,Esfahan:32.65,51.67|Karaj:35.84,50.94|Qom:34.64,50.88|Tabriz:38.08,46.29|Shiraz:29.59,52.58|Ahvaz:31.32,48.67|Kermanshah:34.31,47.07|Sanandaj:35.31,46.99|Ilam:33.64,46.42|Qazvin:36.28,50.00|Marivan:35.52,46.18|Khomein:33.64,50.08|Dezful:32.38,48.40|Andimeshk:32.46,48.36|Bandar Abbas:27.18,56.27|Bushehr:28.92,50.83|Natanz:33.51,51.92|Fordow,Fordo:34.88,50.99|Arak:34.09,49.69|Hamadan,Hamedan:34.80,48.52|Kharg Island:29.23,50.31|Chabahar:25.29,60.64|Urmia:37.55,45.07|Kerman:30.28,57.08|Yazd:31.90,54.37|Khorramabad:33.49,48.36|Abadan:30.34,48.30|Semnan:35.58,53.39|Zanjan:36.68,48.50|Rasht:37.28,49.58|Jask:25.64,57.77|Qeshm:26.95,56.27|Tel Aviv:32.08,34.78|Jerusalem:31.77,35.22|Haifa:32.79,34.99|Beersheba,Beer Sheva:31.25,34.79|Dimona:31.07,35.03|Eilat:29.56,34.95|Baghdad:33.31,44.36|Erbil:36.19,44.01|Basra:30.51,47.78|Doha:25.29,51.53|Manama:26.23,50.59|Kuwait City:29.38,47.99|Dubai:25.20,55.27|Abu Dhabi:24.45,54.38|Fujairah:25.12,56.33|Damavand:35.72,52.06|Malayer:34.30,48.82",
 "ukraine": "Kyiv:50.45,30.52|Kharkiv:49.99,36.23|Odesa:46.48,30.72|Dnipro:48.46,35.05|Zaporizhzhia:47.84,35.14|Kherson:46.64,32.62|Lviv:49.84,24.03|Sumy:50.91,34.80|Chernihiv:51.50,31.29|Mykolaiv:46.98,31.99|Poltava:49.59,34.55|Pokrovsk:48.28,37.18|Kostiantynivka:48.53,37.71|Kramatorsk:48.74,37.58|Donetsk:48.02,37.80|Moscow:55.76,37.62|Belgorod:50.60,36.59|Kursk:51.73,36.19|Bryansk:53.24,34.36|Rostov:47.23,39.72|Krasnodar:45.04,38.98|Novorossiysk:44.72,37.77|Sevastopol:44.62,33.52",
 "gaza": "Gaza City:31.50,34.47|Rafah:31.29,34.25|Khan Younis:31.34,34.30|Deir al-Balah:31.42,34.35|Jabalia:31.53,34.48|Beirut:33.89,35.50|Tyre:33.27,35.20|Sidon:33.56,35.37|Nabatieh:33.38,35.48|Baalbek:34.01,36.21",
 "sudan": "Khartoum:15.50,32.56|Omdurman:15.64,32.48|El Obeid:13.18,30.22|El Fasher:13.63,25.35|Port Sudan:19.62,37.22|Nyala:12.05,24.88|Kadugli:11.01,29.72|Dilling:12.06,29.66",
 "yemen": "Sanaa:15.35,44.20|Aden:12.80,45.03|Taiz:13.58,44.02|Hodeidah:14.80,42.95|Marib:15.46,45.33|Saada:16.94,43.76|Jazan:16.89,42.55|Najran:17.49,44.13|Abha:18.22,42.51|Riyadh:24.71,46.68",
 "myanmar": "Yangon:16.87,96.20|Naypyidaw:19.76,96.08|Mandalay:21.97,96.08|Sittwe:20.15,92.90|Myitkyina:25.38,97.40|Lashio:22.93,97.75",
 "drc": "Goma:-1.68,29.22|Bukavu:-2.51,28.86|Beni:0.49,29.47|Uvira:-3.40,29.14|Butembo:0.14,29.29|Bunia:1.56,30.25"}
ST_GAZ = []
for _th, _s in ST_CITIES.items():
    for _c in _s.split("|"):
        _n, _ll = _c.split(":")
        ST_GAZ.append((_th, _n.split(",")[0], [float(x) for x in _ll.split(",")], re.compile(r"\b(" + "|".join(map(re.escape, _n.split(","))) + r")\b")))
ST_HIT = re.compile(r"\b(air ?strikes?|strikes?|striking|struck|bomb(s|ed|ing|ings)?|missiles?|drones?|explosions?|blasts?|shelling|shelled|rocked|intercept(s|ed|ing|ion)?|under attack|attack(s|ed)? on)\b", re.I)
ST_SKIP = re.compile(r"\b(last (year|month|week|summer|january|february|march|april|may|june|july|august|september|october|november)|feb\.? 28|in (february|march|april)|vow(s|ed)?|image source|image caption|months? ago|years? (ago|earlier)|anniversary|in (january|february|march|april|may|june|july|august|september|october|november) (last|2025|2026)|since (january|february|march|april|may|june|july|august|september)|in (june|july)|threat(s|ens|ened)?|could|would|might|plans? to|warned|denied|no (strikes|explosions)|labor strike|hunger strike|contributed|photo|file)\b", re.I)
ST_BIG = re.compile(r"\b(major|massive|heavy|heaviest|intense|large[- ]scale|wave of|dozens|hundreds|powerful|widespread|multiple|several|series of|leadership|assassinat\w+|explosions? rock\w*|nuclear|supreme leader|commanders?|headquarters|refinery|oil (terminal|facility|depot)|air ?base|ballistic)\b", re.I)
ST_DEAD = re.compile(r"\b(\d{1,4}|dozens|scores)\b[^.]{0,30}\b(killed|dead)\b", re.I)
ST_GN = {"iran": "(strikes OR explosions) (Iran OR Tehran)", "ukraine": "(strike OR drones OR missiles) (Ukraine OR Russia)", "gaza": "strike (Gaza OR Lebanon)",
         "sudan": "(strike OR drone) Sudan", "yemen": "(strike OR missile OR drone) (Yemen OR Houthi)"}
ST_MAJOR_OUTLETS = ["Reuters", "Associated Press", "AP News", "CNN", "BBC", "NPR", "Al Jazeera", "The New York Times", "The Washington Post", "CBS News", "NBC News", "ABC News", "Fox News", "The Guardian", "Sky News", "France 24", "DW", "Axios", "The Wall Street Journal", "Bloomberg", "The Times of Israel", "UPI"]
ST_SAME = {"AP News": "Associated Press", "BBC News": "BBC", "The New York Times": "New York Times", "DW.com": "DW", "France24": "France 24"}
ST_FEEDS = {   # extra outlets read only for the strike map
 "CBS News": "https://www.cbsnews.com/latest/rss/world", "NBC News": "https://feeds.nbcnews.com/nbcnews/public/world",
 "ABC News": "https://abcnews.go.com/abcnews/internationalheadlines", "UPI": "https://rss.upi.com/news/top_news.rss",
 "PBS": "https://www.pbs.org/newshour/feeds/rss/world", "Fox News": "https://moxie.foxnews.com/google-publisher/world.xml",
 "Euronews": "https://www.euronews.com/rss?level=theme&name=news", "Jerusalem Post": "https://rss.jpost.com/rss/rssfeedsfrontpage.aspx",
 "Middle East Eye": "https://www.middleeasteye.net/rss", "Iran International": "https://www.iranintl.com/en/feed"}
ST_NOT_PLACE = re.compile(r"^(['’]s\b| (says|said|has|government|Post|Times|Bureau)\b)")
ST_PAGES = {}   # url -> article paragraphs, kept so each page is read once

def st_sentences(text):
    text = re.sub(r"^\s*[A-Z][A-Z .,/]{2,40}(, \w{3,9}\.? \d{1,2})?\s*(\((Reuters|AP)\))?\s*[-—–]+\s*", "", text)  # dateline city is not a target
    return [x.strip() for x in re.split(r"(?<=[.!?])\s+|\n+|(?<=[a-z][.!?])(?=[A-Z])", text) if x.strip()]

ST_PART = re.compile(r"\b((?:north|south|east|west)(?:ern)?|north-?(?:east|west)(?:ern)?|south-?(?:east|west)(?:ern)?|central|cent(?:er|re)|outskirts)\b(?: (?:of|part of|parts of))?(?: the)?(?: (?:capital|city)(?: of)?,?)?", re.I)
ST_NAMED = re.compile(r"\b((?:[A-Z][\w'’-]+ ){1,3}(?:district|neighbou?rhood|[Ss]quare|[Aa]irport|[Aa]ir [Bb]ase|[Bb]ase|[Cc]omplex|[Rr]efinery|[Hh]otel))\b")

def st_areas(sent, rx):
    """Named spot, part of town or type of site that a sentence ties to this city."""
    out = []
    for m in ST_NAMED.finditer(sent):
        n = re.sub(r"^(The|A|An|In|At|Near) ", "", m.group(1))
        if not re.match(r"(Iranian|Israeli|American|US|The|A|An)\b", n): out.append(n)
    for c in rx.finditer(sent):
        before = sent[max(0, c.start() - 45):c.start()]
        m = list(ST_PART.finditer(before))
        if m and c.start() - (max(0, c.start() - 45) + m[-1].end()) <= 1 and re.search(r"\b(in|of|to|across|over|rock\w*|hit)\b", sent[:c.start()]):
            w = m[-1].group(1).lower()
            if " of" in m[-1].group(0).lower() or w == "central": out.append(w.replace("ern", "") + " " + c.group(0))
    if ST_DMG.search(sent) or re.search(r"\btarget\w*", sent, re.I):
        out += [n for n, p in ST_OBJ if p.search(sent) and n != "Buildings"][:2]
    return out

# Places outside Iran are marked "fired by Iran" only when 2+ outlets (or a government source) say so.
ST_IR_FIRE = re.compile(r"\b(Iran|IRGC|Revolutionary Guards?)( has| have)? (fir(es|ed|ing)|launch(es|ed|ing)?|retaliat(es|ed|ing)|attack(s|ed|ing)|target(s|ed|ing)|strikes back|struck back)\b|\bIranian (ballistic )?(missiles?|drones?|attacks?|strikes?|barrage|retaliation|fire)\b|\b(missiles?|drones?|attacks?|barrage|fire) (fired |launched )?(from|by) (Iran\b|the IRGC)", re.I)
# "Known Israeli": the sentence naming the place credits Israel and does not mention the US or a joint operation.
ST_IL_FIRE = re.compile(r"\bIsraeli (air ?strikes?|strikes?|drones?|missiles?|jets|warplanes|fighter jets|air raids?|attacks?|bombing|shelling)\b|\b(Israel|the IDF|IDF|Israeli (military|army|forces|air force))( has| have)? (struck|strikes|bombed|bombs|attacked|attacks|hit|hits|targeted|targets)\b|\b(strikes?|air ?strikes?|attacks?) (by|from) Israel\b", re.I)
# "Known US": the sentence naming the place credits the US and does not mention Israel.
ST_US_FIRE = re.compile(r"\b(US|U\.S\.|American) (air ?strikes?|strikes?|bombers?|warplanes|jets|drones?|missiles?|attacks?|bombing|forces? (struck|bombed|strikes|attacked))\b|\b(the US|the U\.S\.|United States|CENTCOM|Central Command|American forces|US forces)( has| have)? (struck|strikes|bombed|bombs|attacked|attacks|hit|targeted)\b|\b(strikes?|air ?strikes?|attacks?) (by|from) (the )?(US|United States)\b", re.I)
ST_ISRAEL = re.compile(r"\b(Israel\w*|IDF|joint)\b")
ST_JOINT = re.compile(r"\b(US|U\.S\.|United States|American|joint|Trump)\b")
ST_IN_ISRAEL = {"Tel Aviv", "Jerusalem", "Haifa", "Beersheba", "Dimona", "Eilat"}
ST_IN_IRAQ = {"Baghdad", "Erbil", "Basra"}   # others strike here too, so the sentence naming the city must say it was Iran
ST_ABROAD = {"Tel Aviv", "Jerusalem", "Haifa", "Beersheba", "Dimona", "Eilat", "Doha", "Manama", "Kuwait City", "Dubai", "Abu Dhabi", "Fujairah"} | ST_IN_IRAQ

# Inside Iran, a sentence only about air-defense fire, debris or a false report is not a strike.
ST_NOT_STRIKE = re.compile(r"\b(debris|shrapnel|false (report|alarm|claim)s?|air[- ]defen[cs]es? (were |was |are |is )?(activated|fired|firing|heard|engag\w+|intercept\w+))\b", re.I)

def st_read(items):
    """items: {src, gov, title, body, url, ts}. Returns city markers backed by 2+ outlets or a government source."""
    found = {}
    for i in items:
        for sent in [i["title"]] + [s for s in st_sentences(i["body"]) if len(s) < 400]:
            hits = [m.start() for m in ST_HIT.finditer(sent)]
            if not hits or ST_SKIP.search(sent): continue
            dead = ST_DEAD.search(sent)
            big = bool(ST_BIG.search(sent)) or bool(dead and (not dead.group(1).isdigit() or int(dead.group(1)) >= 10))
            for th, name, ll, rx in ST_GAZ:
                if not any(min(abs(m.start() - h) for h in hits) <= 200 and not ST_NOT_PLACE.match(sent[m.end():]) for m in rx.finditer(sent)): continue
                if th == "iran" and name not in ST_ABROAD and ST_NOT_STRIKE.search(sent): continue
                f = found.setdefault((th, name), {"th": th, "city": name, "ll": ll, "src": {}, "area": {}, "seen": {}, "gov": False, "big": set(), "ts": 0})
                if len(sent) < 300 and '":' not in sent and not ST_OLD.search(sent) and sum(bool(g[3].search(sent)) for g in ST_GAZ) == 1:
                    for a in st_areas(sent, rx): f["area"].setdefault(a, {}).setdefault(ST_SAME.get(i["src"], i["src"]), i["url"])
                key = re.sub(r"\W", "", sent.lower())
                if f["seen"].setdefault(key, i["src"]) != i["src"]: continue   # copied wire text counts once
                f["src"].setdefault(ST_SAME.get(i["src"], i["src"]), {"url": i["url"], "title": i["title"]})
                f["gov"] = f["gov"] or i["gov"]; f["ts"] = max(f["ts"], i["ts"])
                if th == "iran" and name in ST_ABROAD and (ST_IR_FIRE.search(sent) or (name not in ST_IN_IRAQ and ST_IR_FIRE.search(i["title"]))):
                    f.setdefault("iran", {})[ST_SAME.get(i["src"], i["src"])] = i["gov"]
                if name not in ST_IN_ISRAEL and ST_IL_FIRE.search(sent) and not ST_JOINT.search(sent) and not ST_IR_FIRE.search(sent):
                    f.setdefault("il", {})[ST_SAME.get(i["src"], i["src"])] = i["gov"]
                if name not in ST_IN_ISRAEL and ST_US_FIRE.search(sent) and not ST_ISRAEL.search(sent) and not ST_IR_FIRE.search(sent):
                    f.setdefault("us", {})[ST_SAME.get(i["src"], i["src"])] = i["gov"]
                near = any(abs(b.start() - m.start()) <= 90 for b in list(ST_BIG.finditer(sent)) + list(ST_DEAD.finditer(sent)) for m in rx.finditer(sent))
                if big and near and not re.search(r"\b(sirens?|intercept\w*|air defen[cs]es?)\b", sent, re.I): f["big"].add(ST_SAME.get(i["src"], i["src"]))
    out, single = [], {}
    for f in found.values():
        n = len(f["src"])
        if n < 2 and not f["gov"]:
            single[f["th"]] = single.get(f["th"], 0) + 1; continue
        major = len(f["big"]) >= 2 or (f["gov"] and bool(f["big"]))
        out.append({"th": f["th"], "city": f["city"], "ll": f["ll"], "ts": f["ts"], "n": n, "gov": f["gov"], "major": major, "by": next((k for k in ("iran", "il", "us") if len(f.get(k, {})) >= 2 or any(f.get(k, {}).values())), ""),
                    "areas": [{"name": a, "n": len(v), "src": [{"name": k, "url": u} for k, u in list(v.items())[:3]]} for a, v in sorted(f["area"].items(), key=lambda x: -len(x[1]))[:6]],
                    "src": [{"name": k, "url": v["url"], "title": v["title"]} for k, v in list(f["src"].items())[:5]]})
    # Hand-checked attribution, used only while that strike is still in the 48-hour window.
    for x in out:
        if x["th"] == "iran" and x["city"] == "Mashhad" and time.time() < datetime(2027, 1, 4, tzinfo=timezone.utc).timestamp():
            x["by"] = "il"
            x["note"] = "Blue is for the Jan 1 strike aimed at Supreme Leader Khamenei's bunker, reported as Israel's by AP sources and Israeli Army Radio. Checked by hand."
            x["src"] = [{"name": "AP: Israel targeted Khamenei", "url": "https://www.ctvnews.ca/world/mideast-conflict/article/us-military-says-its-dropped-whats-dubbed-the-mother-of-all-bombs-on-an-iranian-island-in-the-strait-of-hormuz/", "title": ""},
                        {"name": "Shafaq: Army Radio and Mashhad bunker", "url": "https://api.shafaq.com/en/World/CENTCOM-Major-combat-operations-against-Iran-s-IRGC-are-under-way", "title": ""}] + x["src"][:3]
    # Saudi Arabia, hand-added: the defense ministry reported an interception, not a hit.
    sa = datetime(2027, 1, 2, 2, tzinfo=timezone.utc).timestamp()
    if time.time() < sa + 48 * 3600 and not any(x["city"] == "Al-Kharj" for x in out):
        out.append({"th": "iran", "city": "Al-Kharj", "ll": [24.15, 47.31], "ts": sa, "n": 2, "gov": True, "major": False, "by": "iran", "areas": [], "shot": True,
                    "note": "Saudi Arabia's defense ministry says it destroyed 5 ballistic missiles launched from Iran toward Al-Kharj. No hit or damage reported. Added by hand.",
                    "src": [{"name": "Reuters", "url": "https://www.reuters.com/world/middle-east/saudi-arabia-says-it-intercepts-five-missiles-launched-iran-reserves-right-2027-01-02/", "title": ""},
                            {"name": "Saudi Press Agency", "url": "https://www.spa.gov.sa/en/N2770196", "title": ""}]})
    for x in out:
        if x["th"] == "iran" and x["city"] == "Dubai" and time.time() < datetime(2027, 1, 4, tzinfo=timezone.utc).timestamp():
            x["by"] = "iran"
            x["note"] = "Green is for the Jan 2 missile alert during Iran's retaliation. The blasts heard were reported as air defense interceptions, and the UAE had not named who fired. Set by hand."
            x["src"] = [{"name": "Straits Times: UAE missile threat", "url": "https://www.straitstimes.com/world/middle-east/explosions-reported-in-dubai-as-uae-detects-missile-threats", "title": ""},
                        {"name": "ABP: blasts were interceptions", "url": "https://news.abplive.com/news/world/us-iran-war-spreads-across-gulf-explosions-rock-dubai-missiles-intercepted-in-saudi-arabia-kuwait-israel-1882619", "title": ""}] + x["src"][:3]
        x["home"] = x["th"] == "iran" and x["city"] not in ST_ABROAD and not x.get("shot")   # inside Iran: shown red as US or Israel
    out.sort(key=lambda x: (not x["major"], -x["n"], -x["ts"]))
    return out, single

# Casualty and damage reports: sentences quoted from the news, never estimated here.
ST_WORDS = {w: i for i, w in enumerate("one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(), 1)}
_NUM = r"(\d{1,3}(?:,\d{3})+|\d{1,5}|" + "|".join(ST_WORDS) + r"|dozens|scores|several)"
_GAP = r"(?:[ -](?!(?:and|or|missiles?|drones?|strikes?|sites?|cities|times|years?|hours?|minutes?|days?|a\.m|p\.m)\b)[A-Za-z']+){0,4}?"
_VERB = r"(killed|dead|died|injured|wounded|hurt)"
ST_FIG = [re.compile(r"\b" + _NUM + r"\b(?!-year)" + _GAP + r" " + _VERB + r"\b", re.I),
          re.compile(r"\b(killed|killing|injured|injuring|wounded|wounding)(?: at least| more than| about| some)? " + _NUM + r"\b(?!-year)", re.I)]
ST_CHILD = re.compile(r"\b(?:a|an) [\w-]*year-old[\w ,]{0,30}?\b(?:was killed|has died|died|was among the dead)|\b(?:killed|killing) (?:a|an) [\w-]*year-old", re.I)
ST_NONE = re.compile(r"\bno (?:immediate )?(?:reports? of )?(?:direct |major |serious )?(?:injuries|casualties|damage)\b", re.I)
ST_DMG = re.compile(r"\b(destroy\w*|damaged|caught fire|on fire|collapsed|(?:was|were|been) (?:hit|struck|targeted)|direct hit)\b", re.I)
ST_OBJ = [("Homes and apartments", r"residential|homes?\b|houses?\b|apartment"), ("Hotel", r"hotel"), ("Hospital or school", r"hospital|school|clinic"), ("Airport or air base", r"airport|air ?base"),
          ("Oil, gas or chemical site", r"refinery|petrochemical|oil (?:facility|depot|terminal)|gas (?:field|facility|plant)"), ("Power or water", r"power (?:plant|station|grid)|substation|water (?:plant|facility)"),
          ("Nuclear site", r"nuclear (?:site|facility|plant|complex)"), ("Military site", r"missile (?:base|site|launch\w*)|military (?:base|site|compound)|headquarters|air defen[cs]e|bunker"), ("Vehicle", r"vehicle|\bcar\b|truck"), ("Buildings", r"buildings?\b")]
ST_OBJ = [(n, re.compile(p, re.I)) for n, p in ST_OBJ]
ST_OLD = re.compile(r"\b(since|began|war,? which|previous(ly)?|earlier this year|last (year|month|week|summer|january|february|march|april|may|june|july|august|september|october|november)|in (january|february|march|april|june|july)|feb\.? 28|months? ago|years? ago|anniversary|image caption|image source|could|would|might|if |threat\w*|vow\w*)\b", re.I)
ST_ORIGIN = [("Iranian officials or state media", r"\b(Fars|IRNA|IRIB|Tasnim|Mehr|Press ?TV|Iranian (?:state|media|officials?|health)|state (?:media|TV|television)|Medical Council|Red Crescent)\b"),
             ("Israeli officials or emergency services", r"\b(Magen David|MDA|IDF|Home Front|Israel Police|Israeli (?:military|officials?|media)|Channel 1[23]|Ynet)\b"),
             ("a health ministry", r"\bhealth ministry|ministry of health\b"), ("the US military", r"\b(CENTCOM|Central Command|Pentagon)\b"),
             ("Ukrainian or Russian officials", r"\b(governor|mayor|Ukrainian (?:officials?|air force)|Russian (?:officials?|defen[cs]e ministry))\b")]
ST_WHERE = [("gaza", "Gaza", r"\bGaza\b"), ("gaza", "Lebanon", r"\bLeban\w+"), ("ukraine", "Ukraine", r"\bUkrain\w+"), ("ukraine", "Russia", r"\bRussia\w*"), ("sudan", "Sudan", r"\bSudan\w*"),
            ("yemen", "Yemen", r"\b(Yemen\w*|Houthi\w*)"), ("iran", "Israel", r"\b(Israelis|in Israel|Magen David|MDA)\b"), ("iran", "Iran", r"\bin Iran\b|\bacross Iran\b|\bIranians\b"),
            ("myanmar", "Myanmar", r"\bMyanmar\b"), ("drc", "DR Congo", r"\bCongo\w*")]

def st_toll(items):
    found = {}
    def add(th, place, kind, label, i, sent):
        f = found.setdefault((th, place, kind, label), {"th": th, "place": place, "kind": kind, "label": label, "src": {}, "ts": 0, "quote": "", "origin": ""})
        f["src"].setdefault(ST_SAME.get(i["src"], i["src"]), i["url"]); f["ts"] = max(f["ts"], i["ts"])
        if not f["quote"] or len(sent) < len(f["quote"]): f["quote"] = sent[:300]
        if not f["origin"]: f["origin"] = next((n for n, p in ST_ORIGIN if re.search(p, sent, re.I) and (th == "ukraine" or not n.startswith("Ukrainian"))), "")
    for i in items:
        if not ST_HIT.search(i["title"]): continue
        for sent in [i["title"]] + st_sentences(i["body"]):
            if len(sent) > 350 or '":' in sent or ST_OLD.search(sent) or re.search(r"\b(grenade|ceasefire violations|before it came|christmas)\b", sent, re.I): continue
            city = next(((th, name) for th, name, ll, rx in ST_GAZ if any(not ST_NOT_PLACE.match(sent[m.end():]) for m in rx.finditer(sent))), None)
            many = sum(bool(g[3].search(sent)) for g in ST_GAZ) > 1
            if many: city = None   # several cities in one sentence: do not pin the figure on one of them
            where = city or next(((th, name) for th, name, p in ST_WHERE if re.search(p, sent)), None)
            if not where: continue
            th, place = where
            if ST_NONE.search(sent):
                add(th, place, "none", "No direct injuries or major damage reported" if "damage" in sent.lower() else "No injuries or casualties reported yet", i, sent); continue
            for k, rx in enumerate(ST_FIG):
                for m in rx.finditer(sent):
                    num, verb = (m.group(1), m.group(2)) if k == 0 else (m.group(2), m.group(1))
                    num = str(ST_WORDS.get(num.lower(), num.lower())).replace(",", "")
                    dead = verb.lower().startswith(("kill", "dead", "die"))
                    add(th, place, "dead" if dead else "hurt", num + (" killed" if dead else " injured"), i, sent)
            if ST_CHILD.search(sent): add(th, place, "dead", "a child killed", i, sent)
            if not many and ST_DMG.search(sent):
                obj = next((n for n, p in ST_OBJ if p.search(sent)), None)
                if obj: add(th, place, "damage", obj, i, sent)
    out = [{**f, "n": len(f["src"]), "src": [{"name": k, "url": u} for k, u in list(f["src"].items())[:5]]} for f in found.values()]
    order = {"dead": 0, "hurt": 1, "damage": 2, "none": 3}
    out.sort(key=lambda x: (x["n"] < 2, order[x["kind"]], -x["n"], -x["ts"]))
    return out

def st_feed(xml, name, gov, now, google=False):
    out = []
    try: root = ET.fromstring(xml.lstrip())
    except Exception: return None
    A = "{http://www.w3.org/2005/Atom}"
    for it in list(root.iter("item")) + list(root.iter(A + "entry")):
        clean = lambda *tags: next((html_mod.unescape(re.sub(r"<[^>]+>", " ", e.text)).strip() for t in tags for e in [it.find(t)] if e is not None and e.text), "")
        title = clean("title", A + "title"); body = "" if google else clean("description", A + "summary")[:800]
        le = it.find(A + "link")
        url = clean("link") or (le.get("href", "") if le is not None else "")
        src = name
        if google:
            src = clean("source")
            if src not in ST_MAJOR_OUTLETS: continue
            if title.endswith(" - " + src): title = title[:-len(src) - 3]
        try:
            d = clean("pubDate", A + "updated", A + "published")
            try: dt = parsedate_to_datetime(d)
            except Exception: dt = datetime.fromisoformat(d.replace("Z", "+00:00"))
            ts = (dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)).timestamp()
        except Exception:
            continue
        if ts < now - 48 * 3600 or not url.startswith("http"): continue
        out.append({"src": src, "gov": gov, "title": title, "body": body, "url": url, "ts": ts, "google": google})
    return out

@app.get("/api/strikes")
async def strikes():
    async def f():
        now = time.time()
        feeds = [(n, u, False) for n, u in {**NEWS_FEEDS, **ST_FEEDS}.items()] + [(n, u, True) for n, u in GOV_FEEDS.items()]
        async with httpx.AsyncClient(timeout=20, follow_redirects=True, headers=BROWSER) as c:
            async def one(n, u, gov):
                try:
                    r = await c.get(u); r.raise_for_status()
                    return st_feed(r.text, n, gov, now)
                except Exception:
                    return None
            async def gn(q):
                try:
                    r = await c.get("https://news.google.com/rss/search", params={"q": q + " when:2d", "hl": "en-US", "gl": "US", "ceid": "US:en"}); r.raise_for_status()
                    return st_feed(r.text, "", False, now, True) or []
                except Exception:
                    return []
            res = await asyncio.gather(*[one(*x) for x in feeds])
            extra = await asyncio.gather(*[gn(q) for q in ST_GN.values()])
            failed = [x[0] for x, r in zip(feeds, res) if r is None]
            if len(feeds) - len(failed) < 4: raise RuntimeError("too few feeds answered")
            items = [i for r in res for i in r or []]
            # read the article text of strike stories, newest first, so cities named below the headline count
            theater = re.compile(r"\b(Iran|Ukrain|Russia|Gaza|Leban|Sudan|Yemen|Houthi|Israel|Myanmar|Congo)")
            want = [i for i in sorted(items, key=lambda x: -x["ts"])
                    if ST_HIT.search(i["title"]) and (theater.search(i["title"]) or any(g[3].search(i["title"]) for g in ST_GAZ))][:80]
            async def page(i):
                if i["url"] not in ST_PAGES:
                    try:
                        r = await c.get(i["url"]); r.raise_for_status()
                        ps = [html_mod.unescape(re.sub(r"<[^>]+>", "", p)).strip() for p in re.findall(r"<p[^>]*>(.*?)</p>", r.text, re.S)]
                        ST_PAGES[i["url"]] = "\n".join(p for p in ps if len(p) > 40)[:5000]   # top of the story; later paragraphs are background
                    except Exception:
                        return
                i["body"] = i["body"] + "\n" + ST_PAGES[i["url"]]
            await asyncio.gather(*[page(i) for i in want])
            while len(ST_PAGES) > 300: ST_PAGES.pop(next(iter(ST_PAGES)))
        out, single = st_read(items + [i for r in extra for i in r])
        return {"items": out, "toll": st_toll(items + [i for r in extra for i in r]), "single": single, "answered": len(feeds) - len(failed), "total": len(feeds), "failed": failed,
                "search": any(extra), "checked": now}
    d = await cached("strikes", 300, f)
    if d.get("stale") and time.time() - d.get("checked", 0) > 3600: return {"ok": False, "error": "check is out of date"}
    return d

# ---------- IRAN RETALIATION WATCH (Predictive Planning) ----------
# Shows the highest stage reported, not a percentage. It cannot find or count sleeper cells.
# A stage counts only with 3+ outlets on the same story, or a government source.
RW_STAGES = [(1, "Trigger overseas", "Leaders killed or targeted, nuclear sites hit, or calls for revenge abroad"),
             (2, "Signal aimed at the US", "Activation alerts, or threats to strike inside the United States"),
             (3, "Movement in the US", "FBI or DHS Iran warnings, arrests of Iran-linked agents, surveillance of officials or bases"),
             (4, "Action in the US", "A disrupted plot or an attack tied to Iran")]
RW_IRAN = r"(Iran(ian)?s?|Tehran|IRGC|Revolutionary Guards?|Quds|Hezbollah|Hizballah|Kata.ib)"
RW_HOME = r"(in(side)? the (U\.?S\.?|United States)\b|on (U\.?S\.?|American) soil|US homeland|U\.S\. homeland|in America\b|American cit(y|ies)|U\.S\. cit(y|ies)|New York|Washington|Los Angeles|Texas|Florida|California|Michigan|Kansas|Wichita)"
def _rw(*p): return [re.compile(x, re.I) for x in p]
RW_NEED = {   # every pattern in one group must appear in the headline
    1: [_rw(r"(Khamenei|supreme leader|IRGC (chief|commander)|Iran(ian|'s|’s)? (president|leaders?|leadership|commander|general))", r"\b(kill\w*|dead|dies|assassinat\w*|target\w*|struck|strikes?|hit)\b"),
        _rw(RW_IRAN, r"nuclear (sites?|facilit\w+|program\w*)", r"\b(strik\w+|struck|bomb\w*|attack\w*|hit)\b"),
        _rw(r"(Iran|cleric|ayatollah|fatwa)", r"\b(fatwa|calls? for (revenge|jihad)|avenge)\b")],
    2: [_rw(r"sleeper (cell|agent|asset)s?"),
        _rw(RW_IRAN, r"activat\w+", r"\b(cells?|operatives?|agents?|assets?)\b"),
        _rw(RW_IRAN, r"\b(vow\w*|threat\w*|warns?)\b", r"\b(strike|attack|revenge|retaliat\w*|hit|kill)\w*", RW_HOME),
        _rw(r"(Iran|cleric|ayatollah)", r"(fatwa|revenge|kill)", r"\bTrump\b", r"\b(vow|call|order|issu|threat)\w*")],
    3: [_rw(r"\b(FBI|DHS|Homeland Security|NYPD|police|sheriff|terror\w* (advisory|bulletin))\b", RW_IRAN, r"\b(warns?|warning|alert\w*|bulletin|advisory|heighten\w*|step(s|ped)? up|increas\w+ (security|patrols))\b"),
        _rw(RW_IRAN, r"\b(agent|operative|spy|national|man|woman|citizen)\b", r"\b(arrest\w*|charged|indicted|detained)\b", r"(\bU\.?S\.?\b|American|FBI|federal|" + RW_HOME + ")"),
        _rw(RW_IRAN, r"surveil\w+|casing|scouting", r"(official|military base|Trump|senator|synagogue|" + RW_HOME + ")")],
    4: [_rw(RW_IRAN, r"\b(plot (foiled|disrupted|thwarted)|(foil|disrupt|thwart)\w* .{0,30}plot|attack(s|ed)? (in|on)|shooting|bombing|assassination attempt)", RW_HOME)]}
RW_MAYBE = re.compile(r"\?|\b(could|may|might|fears?|what to know|explain\w*|opinion|analysis|how |why |anniversary|years? (ago|after)|film|book)", re.I)
RW_NOT = re.compile(r"\b(cyber|hack\w*|sanction\w*|oil price|stocks?|markets?)\b", re.I)
RW_Q = ['("supreme leader" OR Khamenei OR IRGC) (killed OR targeted OR strike)', 'Iran nuclear sites strikes', 'Iran sleeper cells',
        'Iran (fatwa OR threatens) ("American soil" OR "inside the United States" OR Trump)', '(FBI OR DHS) Iran (warns OR alert OR bulletin)',
        'Iranian (agent OR operative) (arrested OR charged)', 'Iran plot (foiled OR disrupted) United States']
# Confirmed by hand when the watch was built. Later items are found automatically.
RW_LOG = [
 {"stage": 1, "d": "2027-01-01", "title": "US and Israel strike Iran, targeting Supreme Leader Mojtaba Khamenei and nuclear sites. His fate was unknown.", "how": "hand-checked",
  "src": [{"name": "Reuters", "url": "https://www.reuters.com/world/middle-east/us-israel-attacks-raise-question-over-fate-irans-new-supreme-leader-2027-01-02/"},
          {"name": "NPR", "url": "https://www.npr.org/2027/01/01/nx-s1-6099077/us-israel-strike-iran"},
          {"name": "CNN", "url": "https://us.cnn.com/2027/01/01/world/live-news/us-iran-strikes"}]}]
RW_NOTES = [
 {"text": "Iran's Revolutionary Guard said it was striking US and Israeli targets in retaliation. That is military action in the region, so it does not count as a signal aimed inside the US.", "name": "AP", "url": "https://www.local10.com/news/politics/2027/01/01/irans-state-run-broadcaster-says-missiles-have-been-fired-at-enemy-targets/"},
 {"text": "March 2026: after Iran's previous supreme leader was killed, a federal alert described an intercepted transmission that might have been meant to activate sleeper assets. It named no specific threat. One original report, so it is background only.", "name": "ABC News", "url": "https://abcnews.com/US/iran-activating-sleeper-cells-alert/story?id=130897687"},
 {"text": "Retaliation can come late. Prosecutors said a plot to murder John Bolton that began in October 2021 was likely revenge for a January 2020 killing.", "name": "US Justice Department", "url": "https://www.justice.gov/usao-dc/pr/member-irans-islamic-revolutionary-guard-corps-irgc-charged-plot-murder-former-national"}]
RW_FILE = _os.path.join(_os.path.dirname(HFILE), "iran_watch.json") if HFILE else None
RW_AUTO = {}
if RW_FILE:
    try: RW_AUTO.update(json.load(open(RW_FILE)))
    except Exception: pass

def rw_stage(title):
    if RW_NOT.search(title): return 0
    maybe = RW_MAYBE.search(title)
    for n in (4, 3, 2, 1):
        # "may be activating" still counts for a signal when it rests on an official alert or intercept
        if maybe and n > 1 and not (n == 2 and "?" not in title and re.search(r"\b(alert|intercept\w*|bulletin)\b", title, re.I)): continue
        if any(all(p.search(title) for p in g) for g in RW_NEED[n]): return n
    return 0

def rw_words(t):
    return {w for w in re.findall(r"[a-z]{4,}", t.lower())} - {"iran", "irans", "iranian", "says", "said", "with", "after", "that", "this", "from", "over", "live", "updates", "news", "strikes", "strike", "united", "states"}

def rw_cluster(items):
    """items: {src, gov, title, url, ts}. Returns stories per stage; ok=True when 3+ outlets or a government source."""
    groups = []
    for i in sorted(items, key=lambda x: x["ts"]):
        n = rw_stage(i["title"])
        if not n: continue
        w = rw_words(i["title"])
        g = next((g for g in groups if g["stage"] == n and len(w & g["w"]) >= max(2, 0.3 * min(len(w), len(g["w"])))), None)
        if not g:
            g = {"stage": n, "w": w, "src": {}, "gov": False, "ts": i["ts"], "title": i["title"]}; groups.append(g)
        g["src"].setdefault(i["src"], i["url"]); g["gov"] = g["gov"] or i["gov"]; g["ts"] = max(g["ts"], i["ts"])
    return [{"stage": g["stage"], "d": datetime.fromtimestamp(g["ts"], timezone.utc).date().isoformat(), "title": g["title"], "how": "automatic",
             "ok": g["gov"] or len(g["src"]) >= 3, "gov": g["gov"], "src": [{"name": k, "url": v} for k, v in list(g["src"].items())[:4]]} for g in groups]

async def rw_headlines():
    async def f():
        now = time.time()
        feeds = [(n, u, False) for n, u in {**NEWS_FEEDS, **ST_FEEDS}.items()] + [(n, u, True) for n, u in GOV_FEEDS.items()]
        async with httpx.AsyncClient(timeout=20, follow_redirects=True, headers=BROWSER) as c:
            async def one(n, u, gov):
                try:
                    r = await c.get(u); r.raise_for_status()
                    return st_feed(r.text, n, gov, now)
                except Exception:
                    return None
            async def gn(q):
                try:
                    r = await c.get("https://news.google.com/rss/search", params={"q": q + " when:2d", "hl": "en-US", "gl": "US", "ceid": "US:en"}); r.raise_for_status()
                    return st_feed(r.text, "", False, now, True)
                except Exception:
                    return None
            res = await asyncio.gather(*[one(*x) for x in feeds])
            extra = await asyncio.gather(*[gn(q) for q in RW_Q])
        answered = sum(r is not None for r in res); searched = sum(r is not None for r in extra)
        if answered < 8: raise RuntimeError("too few feeds answered")   # news search is an extra; it is often refused
        return {"items": [i for r in res + extra for i in r or []], "checked": now, "answered": answered, "total": len(feeds), "searched": searched, "searches": len(RW_Q)}
    return await cached("rw_headlines", 600, f)

async def iran_watch_refresh():
    try:
        d = await rw_headlines()
    except Exception:
        d = {}
    stories = rw_cluster(d.get("items", []))
    for s in [s for s in stories if s["ok"]]:
        w = rw_words(s["title"])
        # the same days' trigger is already on the hand-checked list
        if s["stage"] == 1 and any(o["stage"] == 1 and abs((date.fromisoformat(o["d"]) - date.fromisoformat(s["d"])).days) <= 3 for o in RW_LOG): continue
        same = next((k for k, o in RW_AUTO.items() if o["stage"] == s["stage"] and abs((date.fromisoformat(o["d"]) - date.fromisoformat(s["d"])).days) <= 3 and (s["stage"] == 1 or len(w & rw_words(o["title"])) >= 2)), None)
        if not same: RW_AUTO[f'{s["stage"]}|{s["d"]}|{s["title"][:60]}'] = s
    if RW_FILE:
        try:
            with open(RW_FILE, "w") as f: json.dump(RW_AUTO, f)
        except Exception as e:
            print("iran watch save failed", type(e).__name__)
    return d, stories

@app.get("/api/iranwatch")
async def iranwatch():
    d, stories = await iran_watch_refresh()
    found = list(RW_LOG) + list(RW_AUTO.values())
    today = datetime.now(timezone.utc).date()
    gov_ok = False
    try:   # Justice Department arrests tied to Iran since the watch began
        cases = await te_cases(); gov_ok = True
        for c in cases["cases"]:
            if "state" in c["t"] and c["d"] >= "2027-01-01" and re.search(r"Iran|IRGC|Hizballah|Hezbollah", c["title"], re.I):
                found.append({"stage": 3, "d": c["d"], "title": c["title"], "how": "automatic", "src": [{"name": "US Justice Department", "url": c["url"]}]})
    except Exception:
        pass
    try:
        nat = await cached("natalerts", 300, natalerts_fetch)
        if nat.get("ntas") not in (None, "NONE") and "iran" in str(nat.get("ntas_detail", "")).lower():
            found.append({"stage": 3, "d": today.isoformat(), "title": "A DHS terrorism advisory that mentions Iran is in force.", "how": "automatic", "src": [{"name": "DHS", "url": "https://www.dhs.gov/national-terrorism-advisory-system"}]})
    except Exception:
        pass
    recent = (today - timedelta(days=30)).isoformat()
    now_stage = max([x["stage"] for x in found if x["d"] >= recent], default=0)
    stages = []
    for n, name, what in RW_STAGES:
        hits = sorted([x for x in found if x["stage"] == n], key=lambda x: x["d"], reverse=True)
        stages.append({"n": n, "name": name, "what": what, "hits": hits[:8], "last": hits[0]["d"] if hits else None,
                       "recent": bool(hits and hits[0]["d"] >= recent), "unconfirmed": [s for s in stories if s["stage"] == n and not s["ok"]][-3:]})
    return {"ok": bool(d.get("ok")), "stale": bool(d.get("stale")) and time.time() - d.get("checked", 0) > 3600, "checked": d.get("checked"),
            "answered": d.get("answered"), "total": d.get("total"), "searched": d.get("searched"), "searches": d.get("searches"), "justice_ok": gov_ok, "saved": bool(RW_FILE),
            "now": now_stage, "highest": max([x["stage"] for x in found], default=0), "stages": stages, "notes": RW_NOTES}

# ---------- Bank and fuel system warnings ----------
# WARNING needs one story from 3+ outlets, or a .gov source. 2 outlets (or 1 naming your region) show as UNCONFIRMED.
# A failed search shows NO DATA, never "no signal".
BF_Q = {
 "fuel": '("fuel shortage" OR "gas shortage" OR "diesel shortage" OR "propane shortage" OR "fuel supply emergency" OR "pipeline shutdown" OR "refinery fire") when:3d',
 "bank": '("bank outage" OR "banking outage" OR "ATM outage" OR "direct deposit delays" OR "payment system outage" OR "Zelle outage" OR Fedwire OR FedACH OR "bank run") when:3d'}
BF_HIT = {
 "fuel": re.compile(r"\b((fuel|gas|gasoline|diesel|propane) (shortages?|supply (emergency|disruption|warning)|outages?|rationing)|(pipeline|refinery) (shutdown|shut ?down|shuts|outage|fire|explosion|cyber ?attack)|(run|running|ran) out of (gas|fuel|diesel))\b", re.I),
 "bank": re.compile(r"\b((bank|banking|ATM|card|payment|payments|Zelle|Fedwire|FedACH|direct deposit)s?\b.{0,40}?\b(outages?|down|disruptions?|delays?|delayed|glitch|cyber ?attack)|(outages?|disruptions?) (at|hits?) .{0,30}?banks?|bank run)\b", re.I)}
BF_SKIP = re.compile(r"\b(blood|food|power|river) bank|West Bank|anniversary|years? (ago|after)|stocks?|shares", re.I)
BF_REGION = re.compile(r"\b(Kansas|Wichita|Derby|Missouri|Oklahoma|Arkansas)\b")
BF_US = re.compile(r"\b(U\.S\.|US|USA|United States|American|Nationwide|Chase|Bank of America|Wells Fargo|Citibank|Citi|Capital One|U\.S\. Bank|PNC|Truist|Zelle|Fedwire|FedACH|Colonial Pipeline|Midwest|Gulf Coast|East Coast|West Coast)(?![\w])")

def bf_us(t):
    return bool(BF_US.search(t) or BF_REGION.search(t) or any(re.search(r"\b" + n + r"\b", t) for n in STATES))

def bf_parse(xml):
    out = []
    for it in ET.fromstring(xml.encode()).iter("item"):
        src = it.find("source")
        name = (src.text or "").strip() if src is not None else ""
        title = (it.findtext("title") or "").strip()
        if name and title.endswith(" - " + name): title = title[:-len(name) - 3]
        try: ts = parsedate_to_datetime(it.findtext("pubDate")).timestamp()
        except Exception: continue
        out.append({"title": title, "name": name, "url": it.findtext("link") or "", "ts": ts,
                    "gov": (src.get("url") or "").rstrip("/").endswith(".gov") if src is not None else False})
    return out

def bf_grade(kind, items, now):
    groups = []
    for i in sorted(items, key=lambda x: -x["ts"]):
        t = i["title"]
        if i["ts"] < now - 72 * 3600 or not BF_HIT[kind].search(t) or BF_SKIP.search(t) or not bf_us(t): continue
        tk = toks(t)
        g = next((g for g in groups if len(tk & g["tk"]) >= 3 and len(tk & g["tk"]) / max(1, min(len(tk), len(g["tk"]))) >= 0.45), None)
        if g: g["items"].append(i)
        else: groups.append({"tk": tk, "items": [i]})
    out = []
    for g in groups:
        its = g["items"]; n = len({x["name"] for x in its}); gov = any(x["gov"] for x in its)
        out.append({"title": its[0]["title"], "url": its[0]["url"], "n": n, "gov": gov, "ok": gov or n >= 3,
                    "region": any(BF_REGION.search(x["title"]) for x in its), "sources": [x["name"] for x in its][:3]})
    out = [x for x in out if x["ok"] or x["n"] >= 2 or x["region"]]  # a lone national story is not a signal
    out.sort(key=lambda x: (not x["ok"], not x["region"], -x["n"]))
    return out[:5]

async def bankfuel_fetch():
    now = time.time(); out = {"checked": now}
    async with httpx.AsyncClient(timeout=25, follow_redirects=True, headers=BROWSER) as c:
        for kind, q in BF_Q.items():
            try:
                for attempt in (1, 2):
                    try:
                        r = await c.get("https://news.google.com/rss/search", params={"q": q, "hl": "en-US", "gl": "US", "ceid": "US:en"})
                        r.raise_for_status(); break
                    except Exception:
                        if attempt == 2: raise
                        await asyncio.sleep(2)
                items = bf_grade(kind, bf_parse(r.text), now)
                level = "WARNING" if any(x["ok"] for x in items) else "UNCONFIRMED" if items else "NO SIGNAL"
                out[kind] = {"level": level, "items": items}
            except Exception as e:
                print("bankfuel failed", kind, type(e).__name__)
                out[kind] = {"level": "NO DATA", "items": []}
    return out

@app.get("/api/bankfuel")
async def bankfuel():
    return await cached("bankfuel", 900, bankfuel_fetch)

# ---------- Fuel and banking risk rating (Predictive Planning) ----------
# A points rating for the next 7 days, NOT a forecast of a specific outage. Thresholds are judgment calls and untested.
EIA_S = {"gas": "WGTSTP21", "dist": "WDISTP21", "ref": "W_NA_YUP_R20_PER", "pgas": "EMM_EPMR_PTE_R20_DPG", "pdsl": "EMD_EPD2D_PTE_R20_DPG"}

def eia_xls(content):
    """Rows from EIA's downloadable weekly history workbook, newest first."""
    import xlrd
    sh = xlrd.open_workbook(file_contents=content).sheet_by_name("Data 1")
    rows = [(date(1899, 12, 30) + timedelta(days=int(sh.cell_value(i, 0))), float(sh.cell_value(i, 1)))
            for i in range(3, sh.nrows) if isinstance(sh.cell_value(i, 0), float) and isinstance(sh.cell_value(i, 1), float)]
    return sorted(rows, reverse=True)

def eia_xls(content):
    """Rows from EIA's downloadable weekly history workbook, newest first."""
    import xlrd
    sh = xlrd.open_workbook(file_contents=content).sheet_by_name("Data 1")
    rows = [(date(1899, 12, 30) + timedelta(days=int(sh.cell_value(i, 0))), float(sh.cell_value(i, 1)))
            for i in range(3, sh.nrows) if isinstance(sh.cell_value(i, 0), float) and isinstance(sh.cell_value(i, 1), float)]
    return sorted(rows, reverse=True)

def eia_xls(content):
    """Rows from EIA's downloadable weekly history workbook, newest first."""
    import xlrd
    sh = xlrd.open_workbook(file_contents=content).sheet_by_name("Data 1")
    rows = [(date(1899, 12, 30) + timedelta(days=int(sh.cell_value(i, 0))), float(sh.cell_value(i, 1)))
            for i in range(3, sh.nrows) if isinstance(sh.cell_value(i, 0), float) and isinstance(sh.cell_value(i, 1), float)]
    return sorted(rows, reverse=True)

async def eia_midwest():
    key = os.environ.get("EIA_API_KEY")
    out = {}
    async with httpx.AsyncClient(timeout=30, follow_redirects=True) as c:
        for k, sid in EIA_S.items():
            if key:
                try:
                    r = await c.get(f"https://api.eia.gov/v2/seriesid/PET.{sid}.W", params={"api_key": key}); r.raise_for_status()
                    rows = [(date.fromisoformat(x["period"]), float(x["value"])) for x in r.json()["response"]["data"] if x.get("value") is not None]
                    out[k] = sorted(rows, reverse=True); continue
                except Exception as e:
                    print("EIA API failed", k, type(e).__name__)
            try:  # no key needed
                r = await c.get(f"https://www.eia.gov/dnav/pet/hist_xls/{sid}w.xls"); r.raise_for_status()
                out[k] = eia_xls(r.content)
            except Exception as e:
                print("EIA file failed", k, type(e).__name__)
    if not out: raise RuntimeError("no EIA data")  # so an empty result is not cached for hours
    return {"series": out}

def vs_normal(rows):
    """Latest value against the average of the same week in the 5 earlier years, in percent."""
    d, v = rows[0]; past = []
    for y in range(1, 6):
        t = d - timedelta(days=round(365.25 * y))
        near = min(rows, key=lambda x: abs((x[0] - t).days))
        if abs((near[0] - t).days) <= 7: past.append(near[1])
    return (v / (sum(past) / len(past)) - 1) * 100 if len(past) >= 4 else None

def bank_holidays(y):
    nth = lambda m, wd, n: date(y, m, 1) + timedelta(days=(wd - date(y, m, 1).weekday()) % 7 + 7 * (n - 1))
    last_mon_may = date(y, 5, 31) - timedelta(days=date(y, 5, 31).weekday())
    fixed = {"New Year's Day": date(y, 1, 1), "Juneteenth": date(y, 6, 19), "Independence Day": date(y, 7, 4), "Veterans Day": date(y, 11, 11), "Christmas": date(y, 12, 25)}
    out = {n: d + timedelta(days=1) if d.weekday() == 6 else d for n, d in fixed.items()}
    out.update({"Martin Luther King Jr. Day": nth(1, 0, 3), "Presidents Day": nth(2, 0, 3), "Memorial Day": last_mon_may,
                "Labor Day": nth(9, 0, 1), "Columbus Day": nth(10, 0, 2), "Thanksgiving": nth(11, 3, 4)})
    return out

def rate_fuel(eia, winter, news, today):
    pts, why, missing, forced = 0, [], [], False
    S = eia or {}
    fresh = lambda k: k in S and len(S[k]) > 1 and (today - S[k][0][0]).days <= 16
    for k, name in (("gas", "gasoline"), ("dist", "diesel and heating fuel")):
        pc = vs_normal(S[k]) if fresh(k) else None
        if pc is None: missing.append(f"Midwest {name} stocks"); continue
        add = 2 if pc <= -10 else 1 if pc <= -5 else 0; pts += add
        why.append([add, f"Midwest {name} stocks {abs(pc):.0f}% {'below' if pc < 0 else 'above'} the 5-year average (week of {S[k][0][0]:%b %d})"])
    for k, name in (("pgas", "gasoline"), ("pdsl", "diesel")):
        if not fresh(k): missing.append(f"Midwest {name} price"); continue
        ch = (S[k][0][1] / S[k][1][1] - 1) * 100
        add = 2 if ch >= 7 else 1 if ch >= 3 else 0; pts += add
        why.append([add, f"Midwest {name} ${S[k][0][1]:.2f}, {'up' if ch >= 0 else 'down'} {abs(ch):.1f}% in a week"])
    if fresh("ref"):
        drop = S["ref"][1][1] - S["ref"][0][1]; add = 1 if drop >= 8 else 0; pts += add
        why.append([add, f"Midwest refineries running at {S['ref'][0][1]:.0f}% of capacity"])
    else: missing.append("refinery activity")
    if winter is None: missing.append("winter storm outlook")
    else:
        add = 2 if winter >= 50 else 1 if winter >= 25 else 0; pts += add
        why.append([add, f"Winter storm signal for Kansas and neighbors: {winter:.0f} of 100"])
    if not news or news["level"] == "NO DATA": missing.append("fuel news check")
    else:
        if news["level"] == "WARNING":
            reg = any(x["ok"] and x["region"] for x in news["items"]); pts += 2; forced = reg
            why.append([2, "Confirmed fuel supply warning" + (" naming your region" if reg else "")])
        elif news["level"] == "UNCONFIRMED": pts += 1; why.append([1, "Unconfirmed fuel supply reports"])
        else: why.append([0, "No fuel supply warning in the news"])
    level = "HIGH" if forced or pts >= 4 else "ELEVATED" if pts >= 2 else "LOW"
    if level == "LOW" and missing: level = "NO DATA"
    return {"level": level, "points": pts, "why": why, "missing": missing}

def rate_bank(news, advisories, ntas, today):
    pts, why, missing, forced = 0, [], [], False
    if not news or news["level"] == "NO DATA": missing.append("banking news check")
    else:
        if news["level"] == "WARNING": pts += 2; forced = True; why.append([2, "Confirmed banking or payment disruption reports"])
        elif news["level"] == "UNCONFIRMED": pts += 1; why.append([1, "Unconfirmed banking problem reports"])
        else: why.append([0, "No banking outage warning in the news"])
    if advisories is None: missing.append("CISA advisories")
    else:
        hit = []
        for a in advisories:
            try: recent = (today - parsedate_to_datetime(a["date"]).date()).days <= 7
            except Exception: recent = False
            if recent and re.search(r"\b(bank(s|ing)?|financial|payments?|ATM|SWIFT)\b", a["title"], re.I): hit.append(a["title"])
        add = 2 if hit else 0; pts += add
        why.append([add, "CISA advisory on the financial sector: " + hit[0] if hit else "No recent CISA advisory title mentions banking or payments"])
    if ntas is None: missing.append("DHS advisory status")
    else:
        add = 0 if ntas == "NONE" else 1; pts += add
        why.append([add, "DHS terrorism advisory in force" if add else "No DHS terrorism advisory"])
    soon = sorted((d, n) for y in (today.year, today.year + 1) for n, d in bank_holidays(y).items() if 0 <= (d - today).days <= 4)
    if soon: pts += 1; why.append([1, f"Bank holiday {soon[0][0]:%a %b %d} ({soon[0][1]}): payments and deposits may be delayed"])
    level = "HIGH" if forced or pts >= 4 else "WATCH" if pts >= 2 else "NORMAL"
    if level == "NORMAL" and missing: level = "NO DATA"
    return {"level": level, "points": pts, "why": why, "missing": missing}

@app.get("/api/fuelbank_risk")
async def fuelbank_risk():
    async def safe(c):
        try: return await c
        except Exception as e:
            print("fuelbank input failed", type(e).__name__); return None
    eia, ol, news, adv_, nat = await asyncio.gather(safe(cached("eia_mw", 21600, eia_midwest)), safe(outlook()), safe(bankfuel()),
        safe(cisa_rss("https://www.cisa.gov/cybersecurity-advisories/all.xml", 30)), safe(natalerts()))
    winter = None
    try:
        r = ol["regions"]["kansas"]
        if r["anchors"]: winter = max(r["classes_now"]["winter"], r["classes_forecast"]["winter"])
    except Exception: pass
    today = datetime.now(timezone(timedelta(hours=-6))).date()
    return {"ok": True, "checked": time.time(),
            "fuel": rate_fuel((eia or {}).get("series"), winter, (news or {}).get("fuel"), today),
            "bank": rate_bank((news or {}).get("bank"), adv_, (nat or {}).get("ntas"), today)}

# ---------- FORTRESS America tracker ----------
OFFICIAL = ("war.gov", "defense.gov", "media.defense.gov", "whitehouse.gov", "army.mil", "af.mil", "navy.mil", "dvidshub.net")
def _is_official(u):
    h = u.split("//")[-1].split("/")[0].lower()
    return h.endswith(".gov") or h.endswith(".mil") or any(h.endswith(d) for d in OFFICIAL)
FORT_SEEN = {"init": False, "links": set()}
async def fortress_items():
    q = '"FORTRESS America" OR "Next Great American Base" OR "FORTRESS America Program Office"'
    out = []
    async with httpx.AsyncClient(timeout=25, follow_redirects=True, headers=BROWSER) as c:
        r = await c.get("https://news.google.com/rss/search", params={"q": q + " when:30d", "hl": "en-US", "gl": "US", "ceid": "US:en"})
        r.raise_for_status()
        root = ET.fromstring(r.text)
        for it in root.iter("item"):
            src = it.find("source")
            sname = (src.text if src is not None else "") or ""
            surl = (src.get("url") if src is not None else "") or ""
            title = (it.findtext("title") or "").strip()
            if sname and title.endswith(" - " + sname): title = title[: -len(sname) - 3]
            if not re.search(r"fortress|next great american base", title, re.I): continue
            out.append({"title": title, "link": (it.findtext("link") or "").strip(), "date": (it.findtext("pubDate") or "").strip(),
                        "source": sname, "official": _is_official(surl)})
            if len(out) >= 25: break
    return out

@app.get("/api/fortress")
async def fortress():
    async def f():
        return {"items": await fortress_items()}
    return await cached("fortress", 1800, f)

async def fortress_alert():
    d = await fortress()
    if not d.get("ok") or _os.environ.get("FORTRESS_ALERTS","").lower() not in ("1","yes","true","on"): return
    links = {x["link"] for x in d["items"] if x["official"]}
    if FORT_SEEN["init"]:
        new = [x for x in d["items"] if x["official"] and x["link"] not in FORT_SEEN["links"]]
        for x in new[:2]:
            await ntfy("OISAC FORTRESS update", f"{x['title']} ({x['source']})", 3, "shield")
    FORT_SEEN["links"] |= links; FORT_SEEN["init"] = True

async def warm_loop():
    # keep the internet and cell readings ready so the tab opens at once
    while True:
        jobs = [conn_refresh, outage_news, conflicts_auto, christian_reports, strikes, te_cases, iran_watch_refresh]
        if os.environ.get("CLOUDFLARE_API_TOKEN", ""):
            jobs += [cfconn_refresh, carrier_radar, radar_outages]
        await asyncio.gather(*[j() for j in jobs], return_exceptions=True)
        await asyncio.sleep(600)

@app.on_event("startup")
async def _start_warm():
    asyncio.create_task(warm_loop())

@app.on_event("startup")
async def _start_watch():
    asyncio.create_task(watch_loop())

@app.get("/api/watch")
async def watch():
    if not WATCH["updated"]:
        try: await watch_once()
        except Exception as e: return {"ok": False, "error": str(e)[:120]}
    return {"ok": True, "level": WATCH["level"], "label": LVN[WATCH["level"]], "trips": WATCH["trips"], "updated": WATCH["updated"],
            "alerts_on": bool(_os.environ.get("NTFY_TOPIC", "").strip()), "sent_total": WATCH["sent"], "sent_today": DAY["n"], "cap": CFG("ALERT_DAILY_CAP", 10),
            "saved": bool(HFILE),
            "history": [{"t": h["t"], "east": h["east"], "west": h["west"], "texas": h["texas"]} for h in HIST]}

_TEST = {"t": 0}
@app.get("/api/watch/test")
async def watch_test():
    if time.time() - _TEST["t"] < 60: return {"ok": False, "error": "wait a minute between tests"}
    _TEST["t"] = time.time()
    ok = await ntfy("OISAC test alert", "This is a test from your OISAC dashboard. Alerts are working.", 3, "white_check_mark")
    return {"ok": ok, "error": None if ok else "NTFY_TOPIC is not set or ntfy.sh could not be reached"}

# ---------- Health check for the outside "monitor is down" watcher (no login, shows nothing private) ----------
BOOTED = time.time()
def health():
    from starlette.responses import JSONResponse
    u = WATCH["updated"]
    age = (datetime.now(timezone.utc) - datetime.fromisoformat(u)).total_seconds() if u else None
    # readings run every 5 minutes; allow 20, and 10 minutes of warm-up after a restart
    ok = age <= 1200 if age is not None else time.time() - BOOTED < 600
    return JSONResponse({"ok": ok, "reading_age_min": None if age is None else round(age / 60)}, status_code=200 if ok else 503)

# ---------- Login (HTTP Basic) + no search-engine indexing ----------
import base64 as _b64, hmac as _hm, os as _o2
from starlette.responses import Response as _Resp, PlainTextResponse as _Plain
_FAILS = {}
@app.middleware("http")
async def _gate(request, call_next):
    path = request.url.path
    if path == "/robots.txt":
        return _Plain("User-agent: *\nDisallow: /\n", headers={"X-Robots-Tag": "noindex, nofollow"})
    if path == "/health":
        return health()
    user = _o2.environ.get("DASH_USER", ""); pw = _o2.environ.get("DASH_PASS", "")
    creds = [(user, pw)] if user and pw else []
    for _n in range(2, 10):
        _u = _o2.environ.get(f"DASH_USER{_n}", ""); _p = _o2.environ.get(f"DASH_PASS{_n}", "")
        if _u and _p: creds.append((_u, _p))
    resp = None
    if creds:
        ua = request.headers.get("user-agent", "")
        # Render's health check (no browser user agent) may read the bare index page only
        if path == "/" and "Mozilla" not in ua:
            pass
        else:
            ip = (request.headers.get("x-forwarded-for", "") or (request.client.host if request.client else "")).split(",")[0].strip()
            f = _FAILS.get(ip, (0, 0))
            ok = False
            if f[0] >= 8 and time.time() - f[1] < 900:
                return _Plain("Too many attempts. Try again in 15 minutes.", status_code=429)
            h = request.headers.get("authorization", "")
            if h.lower().startswith("basic "):
                try:
                    u, _, p = _b64.b64decode(h[6:]).decode("utf-8").partition(":")
                    for cu, cp in creds:
                        if _hm.compare_digest(u.encode(), cu.encode()) & _hm.compare_digest(p.encode(), cp.encode()): ok = True
                except Exception:
                    ok = False
            if not ok:
                if h: _FAILS[ip] = (f[0] + 1 if time.time() - f[1] < 900 else 1, time.time())
                return _Resp("Login required", status_code=401, headers={"WWW-Authenticate": 'Basic realm="OISAC", charset="UTF-8"', "X-Robots-Tag": "noindex, nofollow"})
            _FAILS.pop(ip, None)
    resp = await call_next(request)
    resp.headers["X-Robots-Tag"] = "noindex, nofollow, noarchive"
    return resp

# ---------- Derby to Marshall route check: weather alerts and power outages along each route ----------
_RS = None
def _in_ring(x, y, ring):
    inside = False; j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i][0], ring[i][1]; xj, yj = ring[j][0], ring[j][1]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi: inside = not inside
        j = i
    return inside

def _polys(geom):
    if not geom: return []
    if geom["type"] == "Polygon": return [geom["coordinates"]]
    if geom["type"] == "MultiPolygon": return geom["coordinates"]
    return []

def _inside(x, y, polys):
    return any(_in_ring(x, y, p[0]) and not any(_in_ring(x, y, h) for h in p[1:]) for p in polys)

def route_samples():
    """Points about every mile along each route, each tagged with its county."""
    global _RS
    if _RS: return _RS
    raw = open("public/routes.js").read()
    R = json.loads(raw[raw.index("=") + 1:].strip().rstrip(";"))["routes"]
    cos = []
    for f in json.load(open("public/counties.geojson"))["features"]:
        if f["id"][:2] not in ("05", "20", "29", "40"): continue
        pl = _polys(f["geometry"]); xs = [c[0] for p in pl for c in p[0]]; ys = [c[1] for p in pl for c in p[0]]
        cos.append((f["id"], f["properties"]["n"], (min(xs), min(ys), max(xs), max(ys)), pl))
    last = [None]
    def county(x, y):
        for c in ([last[0]] if last[0] else []) + cos:
            b = c[2]
            if b[0] <= x <= b[2] and b[1] <= y <= b[3] and _inside(x, y, c[3]):
                last[0] = c; return c[0], c[1]
        return None, None
    out = []
    for r in R:
        pts = r["pts"]; seg = []
        for i in range(1, len(pts)):
            (x1, y1), (x2, y2) = pts[i - 1][:2], pts[i][:2]
            seg.append(((x2 - x1) * 55.0, (y2 - y1) * 69.0))
        total = sum((dx * dx + dy * dy) ** .5 for dx, dy in seg) or 1
        scale = r["miles"] / total; mile = 0.0; nxt = 0.0; sm = []
        for i, (dx, dy) in enumerate(seg):
            d = (dx * dx + dy * dy) ** .5 * scale
            while nxt <= mile + d:
                t = (nxt - mile) / d if d else 0
                x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t; y = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t
                fips, cn = county(x, y); sm.append((x, y, round(nxt), fips, cn)); nxt += 1.0
            mile += d
        out.append({"name": r["name"], "color": r["color"], "miles": r["miles"], "hours": r["hours"], "s": sm})
    _RS = out
    return out

ST_OF = {"05": "AR", "20": "KS", "29": "MO", "40": "OK"}

async def routecheck_fetch():
    routes = await asyncio.to_thread(route_samples)
    alerts, wx_ok = [], True
    try:
        fs = (await get("https://api.weather.gov/alerts/active", params={"area": "KS,MO,OK,AR", "status": "actual", "message_type": "alert,update"})).json()["features"]
        for f in fs:
            p = f["properties"]; end = p.get("ends") or p.get("expires")
            try:
                if end and datetime.fromisoformat(end).timestamp() < time.time(): continue
            except ValueError:
                pass
            ev = p.get("event") or "Alert"
            if "Test" in ev: continue
            rank = 3 if "Warning" in ev else 2 if "Watch" in ev else 1
            alerts.append({"event": ev, "rank": rank, "ends": end, "head": (p.get("headline") or "")[:200], "area": (p.get("areaDesc") or "")[:200],
                           "polys": _polys(f.get("geometry")), "fips": {c[1:] for c in (p.get("geocode") or {}).get("SAME", [])}})
    except Exception:
        wx_ok = False
    outs, po_ok = {}, {}
    for st in ("KS", "MO", "OK", "AR"):
        try:
            for c in (await get("https://poweroutmap.com/api/v1/outages/counties", params={"limit": 500, "state": st})).json()["data"]:
                outs[c["fips"]] = c
            po_ok[st] = True
        except Exception:
            po_ok[st] = False
    cover = {}
    try:
        for x in (await get("https://poweroutmap.com/api/v1/outages/states")).json()["data"]:
            if x["state"] in po_ok: cover[x["state"]] = round((x.get("coverage") or 0) * 100)
    except Exception:
        pass
    res = []
    for r in routes:
        hits = []
        for a in alerts:
            if a["polys"]:
                m = [s for s in r["s"] if _inside(s[0], s[1], a["polys"])]
            else:
                m = [s for s in r["s"] if s[3] in a["fips"]]
            if m:
                hits.append({"event": a["event"], "rank": a["rank"], "ends": a["ends"], "head": a["head"], "from": m[0][2], "to": m[-1][2],
                             "counties": list(dict.fromkeys(f"{s[4]} {ST_OF[s[3][:2]]}" for s in m if s[3]))})
        hits.sort(key=lambda h: (-h["rank"], h["from"]))
        cos = {}
        for s in r["s"]:
            if s[3] and s[3] not in cos: cos[s[3]] = {"name": f"{s[4]} {ST_OF[s[3][:2]]}", "mile": s[2]}
        dark = []   # the county feed lists only counties that have outages
        for fips, c in cos.items():
            o = outs.get(fips)
            if o is None:
                continue
            pct = round((o.get("share_out") or 0) * 100, 2); n = o.get("customers_out") or 0
            lvl = 2 if pct >= 5 else 1 if (pct >= 1 or n >= 500) else 0
            if n: dark.append({**c, "out": n, "pct": pct, "lvl": lvl})
        dark.sort(key=lambda d: d["mile"])
        complete = wx_ok and all(po_ok.values())
        lvl = max([2 if h["rank"] == 3 else 1 for h in hits] + [d["lvl"] for d in dark] + [0])
        status = "AVOID OR DELAY" if lvl == 2 else "USE CAUTION" if lvl == 1 else "NOTHING FLAGGED" if complete else "INCOMPLETE DATA"
        res.append({"name": r["name"], "color": r["color"], "miles": r["miles"], "hours": r["hours"], "lvl": lvl, "status": status,
                    "alerts": hits, "outages": dark, "counties": len(cos),
                    "warnings": sum(h["rank"] == 3 for h in hits), "out": sum(d["out"] for d in dark)})
    wx_complete = wx_ok and all(po_ok.values())
    best = min(range(len(res)), key=lambda i: (res[i]["lvl"], res[i]["warnings"], res[i]["out"], res[i]["hours"])) if res and wx_complete else None
    return {"routes": res, "best": best, "weather_ok": wx_ok, "coverage": cover, "power_failed": [k for k, v in po_ok.items() if not v]}

@app.get("/api/routecheck")
async def routecheck():
    return await cached("routecheck", 300, routecheck_fetch)

app.mount("/", __import__("starlette.staticfiles", fromlist=["StaticFiles"]).StaticFiles(directory="public", html=True), name="static")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", "8000")))
