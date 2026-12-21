// ===== SHTF WATCH, US INTERNET & CELL, FORTRESS AMERICA tabs =====
(function(){
const st=document.createElement('style');st.textContent='#v-conn .gridwrap{grid-template-columns:minmax(280px,340px) 1fr}#ixmap{display:block;width:100%;height:calc(100vh - 230px);min-height:560px;border:1px solid var(--line);background:#02080b}';document.head.appendChild(st);
const WL=['NORMAL','WATCH','WARNING','SHTF'];
const WC=['#2bff88','#35e0f0','#ffae2b','#ff4a3d'];
const lvlR=r=>r==null||r>=.9?0:r>=.75?1:r>=.5?2:3;
const MC=['#2bff88','#ffae2b','#ff4a3d','#ff2bd6'];
const fmt=n=>Number(n).toLocaleString();
const dayDiff=d=>Math.round((new Date(d+'T12:00:00')-Date.now())/864e5);
const when=d=>{const n=dayDiff(d);return n===0?'today':n>0?'in '+n+' days':Math.abs(n)+' days ago'};
const A=(u,t)=>`<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`;

/* ---------------- SHTF WATCH ---------------- */
async function watchLoad(){
  let d=null;try{d=await J(API+'/api/watch');if(!d.ok)d=null}catch(e){}
  const tag=$('w-tag');
  if(!d){tag.className='tag gray';tag.textContent='NO DATA';$('w-sum').innerHTML='<div class="gc"><b>Watch feed unavailable right now</b></div>';return}
  tag.className='tag';tag.style.color=WC[d.level];tag.textContent=d.label;
  $('w-sum').innerHTML=`<div class="gc"><div class="r"><span>Phone alerts</span><span style="color:${d.alerts_on?'#2bff88':'#ffae2b'}">${d.alerts_on?'ON (ntfy)':'OFF: set NTFY_TOPIC on the server'}</span></div>
  <div class="r"><span>Alerts sent today / daily cap</span><span>${d.sent_today} / ${d.cap}</span></div>
  <div class="r"><span>Last check</span><span>${esc(new Date(d.updated).toLocaleTimeString())}</span></div>
  <small>Checked every 5 minutes. WARNING or SHTF on any tripwire, or trouble in two or more areas at once, sends a phone alert. SHTF alerts ignore the daily cap. <a href="${API}/api/watch/test" target="_blank" rel="noopener">Send a test alert</a></small></div>`;
  const doms={cascade:'CASCADE SIGNATURES',power:'POWER',home:'HOME AREA (DERBY, KANSAS)',connectivity:'INTERNET AND CELL'};
  let h='';
  Object.keys(doms).forEach(k=>{const rows=d.trips.filter(t=>t.domain===k);if(!rows.length)return;
    h+=`<div class="gc"><b>${doms[k]}</b>`+rows.map(t=>`<div class="r"><span><i class="sw" style="display:inline-block;width:10px;height:10px;background:${WC[t.lvl]};margin-right:6px"></i>${esc(t.name)}<br><small>${esc(t.detail)}</small></span><span style="color:${WC[t.lvl]}">${WL[t.lvl]}</span></div>`).join('')+'</div>'});
  $('w-trips').innerHTML=h;
  const H=d.history||[];
  if(H.length>2){const W=640,Ht=90;const mx=Math.max(1,...H.map(x=>Math.max(x.east,x.west,x.texas)));
    const pl=(k,c)=>`<polyline fill="none" stroke="${c}" stroke-width="2" points="${H.map((x,i)=>(i/(H.length-1)*W).toFixed(1)+','+(Ht-4-x[k]/mx*(Ht-8)).toFixed(1)).join(' ')}"/>`;
    $('w-hist').innerHTML=`<div class="gc"><b>CUSTOMERS WITHOUT POWER, LAST ${Math.round((H[H.length-1].t-H[0].t)/3600*10)/10} HOURS</b><svg viewBox="0 0 ${W} ${Ht}" style="width:100%;height:90px">${pl('east','#35e0f0')}${pl('west','#ffae2b')}${pl('texas','#ff4a3d')}</svg><small><span style="color:#35e0f0">Eastern</span> · <span style="color:#ffae2b">Western</span> · <span style="color:#ff4a3d">Texas</span> · peak ${fmt(mx)} customers</small></div>`}
  else $('w-hist').innerHTML='<div class="gc"><small>The outage history chart fills in as the server collects samples every 5 minutes.</small></div>';
  $('w-note').innerHTML='What this can and cannot see: public feeds show customers without power, grid frequency and reserves in Texas, internet reachability, and weather warnings. Utilities do not publish substation status in real time, so cascade risk is inferred from how fast outages spread across many states. Eastern, Western and Texas grids are split by state, so border areas are approximate.';
}

/* ---------------- US INTERNET & CELL ---------------- */
let CM2=null,CL2=null,CD=null,CMODE='net',CTYJ=null;
function connInit(){
  if(CM2)return;
  CM2=L.map('ixmap',{zoomControl:true}).setView([38.5,-96.5],4);CM2.setMinZoom(3);CM2.setMaxZoom(9);
  L.tileLayer(ESRI,{attribution:ATT,maxNativeZoom:16,maxZoom:9}).addTo(CM2);
  CM2.createPane('lab2').style.zIndex=450;CM2.getPane('lab2').style.pointerEvents='none';
  L.tileLayer(ESRL,{pane:'lab2',maxNativeZoom:16,maxZoom:9}).addTo(CM2);
  fetch('counties.geojson').then(r=>r.json()).then(g=>{CTYJ=g;connDraw()});
  document.addEventListener('click',e=>{const b=e.target.closest('#c-mode button');if(b){CMODE=b.dataset.m;connDraw()}});
}
function stVal(abbr){
  if(!CD)return null;
  if(CMODE==='net'){const s=CD.states.find(x=>x.st===abbr);return s?s.net:null}
  const c=CD.carriers.find(x=>x.key===CMODE);return c?c.states[abbr]:null;
}
function connDraw(){
  document.querySelectorAll('#c-mode button').forEach(b=>b.classList.toggle('on',b.dataset.m===CMODE));
  $('c-legend').innerHTML='<b>Reachability vs 7-day normal:</b> <span class="sw" style="background:#2bff88"></span> 90%+ <span class="sw" style="background:#ffae2b"></span> 75-90% <span class="sw" style="background:#ff4a3d"></span> 50-75% <span class="sw" style="background:#ff2bd6"></span> under 50% <span class="sw" style="background:#334"></span> not enough data';
  if(!CTYJ||!CM2)return;
  const byF={};if(CD)CD.states.forEach(s=>byF[s.fips]=s);
  if(CL2)CM2.removeLayer(CL2);
  CL2=L.geoJSON(CTYJ,{style:f=>{const s=byF[String(f.id).padStart(5,'0').slice(0,2)];const v=s?stVal(s.st):null;
      if(!CD||v==null)return{color:'#1d5560',weight:.3,fillColor:'#334',fillOpacity:.25};
      const l=lvlR(v);return{color:'#1d5560',weight:.3,fillColor:MC[l],fillOpacity:l?.6:.22}},
    onEachFeature:(f,l)=>{const s=byF[String(f.id).padStart(5,'0').slice(0,2)];const v=s?stVal(s.st):null;
      l.bindTooltip((f.properties.n||'')+(s?', '+s.name+': ':'')+(v==null?'not enough data':Math.round(v*100)+'% of normal'))}}).addTo(CM2);
}
async function connLoad(){
  connInit();
  let d=null;try{d=await J(API+'/api/connectivity');if(!d.ok)d=null}catch(e){}
  CD=d;const tag=$('c-tag');
  let ob='';try{const o=await J(API+'/api/outages');
    if(o.needs_token)ob='<div class="gc"><b>BACKUP OUTAGE LIST (CLOUDFLARE RADAR)</b><small>Not connected. Add a free CLOUDFLARE_API_TOKEN in Render to turn it on.</small></div>';
    else if(!o.ok)ob='<div class="gc"><b>BACKUP OUTAGE LIST (CLOUDFLARE RADAR)</b><small>Unavailable right now.</small></div>';
    else ob='<div class="gc"><b>US OUTAGES, LAST 7 DAYS (CLOUDFLARE RADAR)</b>'+(o.events.length?o.events.slice(0,8).map(e=>'<div class="r"><span>'+esc(e.type||'Outage')+(e.cause?' · '+esc(e.cause):'')+(e.ongoing?' · ONGOING':'')+'<br><small>'+esc(e.desc)+'</small></span><span>'+(e.start?esc(new Date(e.start).toLocaleDateString()):'')+'</span></div>').join(''):'<div class="r"><span>None listed</span><span></span></div>')+'<small>Source: '+A('https://radar.cloudflare.com/outage-center','Cloudflare Radar Outage Center')+'</small></div>';}catch(e){}
  const lim='<div class="gc"><b>WHAT THIS TAB CANNOT SEE</b><small>It sees whole states and whole carrier networks becoming unreachable. It cannot see a single tower, a neighborhood, or weak signal. Missing data is shown as NO DATA, never as normal. Only big outages show up here.</small></div>';
  if(!d){tag.className='tag gray';tag.textContent='NO DATA';
    $('c-cards').innerHTML='<div class="gc"><b>INTERNET MEASUREMENT FEED UNAVAILABLE</b><div class="r"><span>Source</span><span>IODA (Georgia Tech)</span></div><small>The feed is down or slow right now. The page retries automatically. This is not a sign that everything is working.</small></div>'+ob+lim;connDraw();return}
  const worst=Math.max(d.us_lvl,...d.carriers.map(c=>c.lvl),...d.states.map(s=>s.lvl>=2?2:0));
  tag.className='tag';tag.style.color=MC[worst];tag.textContent=['NORMAL','ELEVATED','HIGH','SEVERE'][worst];
  const p=v=>v==null?'n/a':Math.round(v*100)+'%';
  const bad=d.states.filter(s=>s.lvl>=1).sort((a,b)=>a.net-b.net);
  let h=`<div class="gc"><b>US INTERNET · LIVE</b><div class="r"><span>Nationwide reachability vs normal</span><span>${p(d.us)}</span></div><div class="r"><span>States below 90% of normal</span><span>${bad.length}</span></div>${bad.length?`<div class="r"><span>Lowest</span><span>${bad.slice(0,5).map(s=>esc(s.st)+' '+p(s.net)).join(' · ')}</span></div>`:''}</div>`;
  h+=`<div class="gc"><b>CELL CARRIER NETWORKS · LIVE</b>${d.carriers.map(c=>`<div class="r"><span>${esc(c.name)} <small>AS${c.asn}</small></span><span style="color:${MC[c.lvl]}">${p(c.national)} of normal</span></div>`).join('')}<small>Measures whether each carrier's network can be reached from the internet. It is not tower or signal coverage.</small></div>`;
  const ks=d.states.find(s=>s.st==='KS');
  if(ks)h+=`<div class="gc"><b>KANSAS (HOME AREA)</b><div class="r"><span>Internet</span><span style="color:${MC[ks.lvl]}">${p(ks.net)}</span></div>${d.carriers.map(c=>`<div class="r"><span>${esc(c.name)} in Kansas</span><span>${p(c.states.KS)}</span></div>`).join('')}</div>`;
  h+=`<div class="gc"><b>DETECTED OUTAGES, LAST 24 HOURS</b>${d.events.length?d.events.slice(0,8).map(e=>`<div class="r"><span>${esc(e.name)}</span><span>${e.start?esc(new Date(e.start*1000).toLocaleString()):''}</span></div>`).join(''):'<div class="r"><span>None detected by IODA</span><span></span></div>'}</div>`;
  h+=`<div class="gc"><small>Cell tower outages by site are published by the FCC only when it activates its disaster reporting system: ${A('https://www.fcc.gov/disaster-information-reporting-system','FCC DIRS')}. Data: ${A('https://ioda.inetintel.cc.gatech.edu','IODA, Georgia Tech')}.</small></div>`;
  $('c-cards').innerHTML=h+ob+lim;
  $('c-note').textContent='Each state and carrier is compared with its own normal over the past 7 days, using active probing of internet address blocks. A drop means fewer networks answering, which can come from power loss, fiber cuts, or routing problems. Carrier-by-state values are hidden where the carrier has too little data in that state to measure.';
  connDraw();
}

/* ---------------- FORTRESS AMERICA ---------------- */
const MILE=[
 ['2026-09-30','FORTRESS America established by Secretary of War memo','done','Five pillars: energy independence; supply-chain and industrial base resilience; strategic defense reserve; installation hardening and cyber resilience; space and spectrum resilience.',[['https://media.defense.gov/2026/Sep/30/2004009303/-1/-1/1/ESTABLISHMENT-OF-FORTRESS-AMERICA-AS-A-DEPARTMENT-OF-WAR-PROGRAM-FOR-THE-DEFENSE-OF-THE-AMERICAN-HOMELAND.PDF','Memo (media.defense.gov)'],['https://www.war.gov/News/Releases/Release/Article/4615424/secretary-hegseth-announces-six-major-initiatives-at-quantico-speech/','War Department release']]],
 ['2026-10-06','Implementation directive issued; interim Program Office director named','done','Richard "Matt" O\'Malley named interim director; eight senior offices told to assign representatives.',[['https://defensescoop.com/2026/10/07/pentagon-memo-operationalize-fortress-america-program-office/','DefenseScoop']]],
 ['2026-10-20','Cost assessment stage; spending expected as a multiyear ramp-up','partial','No public cost figure, schedule or funding breakdown has been released.',[['https://insidedefense.com/daily-news/pentagon-eyes-multiyear-investment-ramp-fortress-energy-initiative','Inside Defense']]],
 ['2026-10-30','Deadline to stand up the Program Office (30 days)','partial','The process started on time, with an interim director. A full stand-up announcement has not been found in public reporting.',[['https://www.scworld.com/brief/pentagon-launches-fortress-america-program-to-bolster-homeland-defense','SC Media']]],
 ['2026-12-01','Next Great American Base: state nominations closed','done','18 states nominated about 37 sites. Kansas is not among them; Missouri, Oklahoma and Arkansas are.',[['https://www.stripes.com/theaters/us/2026-12-11/states-compete-great-american-military-base-23731308.html','Stars and Stripes'],['https://media.defense.gov/2026/Oct/26/2004019463/-1/-1/1/NGAB-FACTS-AND-FAQ.PDF','NGAB FAQ']]],
 ['2027-06-30','Next Great American Base: site selection anticipated (June 2027), after presentations next spring','target','A target, not a commitment. The base is meant to be a testbed for FORTRESS America, running off the grid for up to 90 days.',[['https://www.wnewsj.com/2026/12/16/wilmington-air-park-could-return-to-its-military-roots-under-governors-proposal/','Wilmington News Journal'],['https://defensewarroom.com/2026/11/17/next-great-american-base-off-grid-underground/','Defense War Room']]],
 [null,'Program Office full operating capability','nodate','The memo says "within months." No date is published.',[['https://media.defense.gov/2026/Sep/30/2004009303/-1/-1/1/ESTABLISHMENT-OF-FORTRESS-AMERICA-AS-A-DEPARTMENT-OF-WAR-PROGRAM-FOR-THE-DEFENSE-OF-THE-AMERICAN-HOMELAND.PDF','Memo']]],
 [null,'Every major installation able to run on its own power for 90 days','nodate','The 90-day figure was reported by news outlets and is not in the public memo. No public deadline, cost, or count of bases that meet it. One official said full achievement could take decades.',[['https://www.pennlive.com/politics/2026/10/why-the-pentagon-wants-major-us-military-bases-ready-to-stand-alone.html','PennLive'],['https://www.chasetactical.com/intel/pentagon-fortress-plan-targets-90-days-of-base-self-reliance','Chase Tactical']]]
];
const BADGE={done:['DONE','#2bff88'],partial:['STARTED','#ffae2b'],target:['TARGET','#35e0f0'],nodate:['NO PUBLIC DATE','#6d9aa0']};
async function fortLoad(){
  const days=-dayDiff('2026-09-30');
  const dated=MILE.filter(m=>m[0]);const done=dated.filter(m=>m[2]==='done').length;
  const tag=$('f-tag');tag.className='tag';tag.style.color='#35e0f0';tag.textContent='DAY '+days;
  let h=`<div class="gc"><b>PROGRESS AGAINST PUBLISHED MILESTONES</b><div class="bar"><i style="width:${done/MILE.length*100}%;background:#35e0f0"></i></div>
   <div class="r"><span>Days since FORTRESS America was established</span><span>${days}</span></div>
   <div class="r"><span>Milestones complete</span><span>${done} of ${MILE.length}</span></div>
   <small>This bar counts published milestones only. The Department of War has not published a percent-complete figure, a full schedule, or a list of which bases already meet the 90-day standard, so how close the program is to finished cannot be measured from public sources.</small></div>`;
  h+='<div class="gc"><b>MILESTONES AND COUNTDOWNS</b>'+MILE.map(m=>{const b=BADGE[m[2]];
    const cd=m[0]?`<br><small>${esc(m[0])} · ${when(m[0])}</small>`:'';
    return `<div class="r" style="align-items:flex-start;gap:12px;border-top:1px solid #12414a;padding:6px 0"><span style="flex:1">${esc(m[1])}${cd}<br><small>${esc(m[3])} ${m[4].map(x=>A(x[0],x[1])).join(' · ')}</small></span><span style="color:${b[1]};white-space:nowrap">${b[0]}</span></div>`}).join('')+'</div>';
  h+='<div class="gc"><b>RELATED SEPTEMBER 30 INITIATIVES</b><div class="r"><span>Project Meridian final report due 120 days after it is established. Counting from Sept. 30 that is about Jan. 28, 2027, but the start date is not published.</span><span>'+when('2027-01-28')+'</span></div><div class="r"><span>Autonomous Warfare Command target date</span><span>Oct. 1, 2027</span></div><small>'+A('https://www.war.gov/News/Releases/Release/Article/4615424/secretary-hegseth-announces-six-major-initiatives-at-quantico-speech/','War Department release')+'</small></div>';
  h+='<div class="gc" id="f-news"><b>LATEST UPDATES</b><div class="r"><span>Loading</span><span></span></div></div>';
  $('f-body').innerHTML=h;
  let d=null;try{d=await J(API+'/api/fortress');if(!d.ok)d=null}catch(e){}
  const box=$('f-news');
  if(!d){box.innerHTML='<b>LATEST UPDATES</b><div class="r"><span>News feed unavailable right now</span><span></span></div>';return}
  box.innerHTML='<b>LATEST UPDATES</b><small>Official War Department and military sources are marked OFFICIAL. News coverage is shown for context and is not verified here.</small>'+d.items.slice(0,14).map(x=>`<div class="r" style="gap:10px"><span>${x.official?'<b style="color:#2bff88">OFFICIAL</b> ':''}${A(x.link,x.title)}<br><small>${esc(x.source)}</small></span><span>${x.date?esc(new Date(x.date).toLocaleDateString()):''}</span></div>`).join('');
}

const prev=window.onView;
window.onView=t=>{prev&&prev(t);
  if(t==='shtf watch')watchLoad();
  else if(t==='us internet & cell'){connInit();setTimeout(()=>{CM2.invalidateSize();connLoad()},50)}
  else if(t==='fortress')fortLoad()};
setInterval(()=>{if(!$('v-watch').classList.contains('hide'))watchLoad();if(!$('v-conn').classList.contains('hide'))connLoad()},300000);
})();
