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

/* browser backup of the outage history, so a server restart does not wipe the chart on this computer */
function keepHist(S){
  let old=[];try{old=JSON.parse(localStorage.getItem('oisac_outhist')||'[]')}catch(e){}
  const cut=Date.now()/1000-86400,all=S.filter(x=>x.t>cut);
  old.forEach(o=>{if(o&&o.t>cut&&!all.some(x=>Math.abs(x.t-o.t)<150))all.push(o)});
  all.sort((a,b)=>a.t-b.t);const out=all.slice(-288);
  try{localStorage.setItem('oisac_outhist',JSON.stringify(out))}catch(e){}
  return out;
}

/* outage history chart with scale, times, current numbers and hover readout */
function drawHist(H){
  const box=$('w-hist');
  if(H.length<3){box.innerHTML='<div class="gc"><b>CUSTOMERS WITHOUT POWER</b><br><small>The history chart fills in as the server collects samples, a few minutes apart. A copy is kept in this browser.</small></div>';return}
  const S=[['east','Eastern','#35e0f0'],['west','Western','#ffae2b'],['texas','Texas','#ff4a3d']];
  const t0=H[0].t,t1=H[H.length-1].t,span=Math.max(1,t1-t0);
  const clock=t=>new Date(t*1000).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
  const day=t=>new Date(t*1000).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
  const full=t=>day(t)+', '+clock(t);
  const short=n=>n>=1e6?+(n/1e6).toFixed(2)+'M':n>=1000?+(n/1000).toFixed(1)+'k':String(n);
  const mx=Math.max(1,...H.map(x=>Math.max(x.east,x.west,x.texas)));
  const raw=mx/4,mag=Math.pow(10,Math.floor(Math.log10(raw||1))),step=[1,2,2.5,5,10].map(m=>m*mag).find(v=>v>=raw)||raw,top=step*Math.ceil(mx/step);
  const X=t=>(t-t0)/span*1000,Y=v=>200-v/top*200;
  // break the line where samples are more than 20 minutes apart, so a gap is not drawn as data
  const path=k=>H.map((x,i)=>(i&&x.t-H[i-1].t<=1200?'L':'M')+X(x.t).toFixed(1)+' '+Y(x[k]).toFixed(1)).join(' ');
  const yt=[];for(let v=0;v<=top+step/2;v+=step)yt.push(v);
  const xt=[0,.25,.5,.75,1].map(f=>[f,t0+span*f]);
  const now=H[H.length-1],ref=[...H].reverse().find(x=>x.t<=t1-1800);
  const rows=S.map(([k,n,c])=>{const hi=H.reduce((a,x)=>x[k]>a[k]?x:a),lo=H.reduce((a,x)=>x[k]<a[k]?x:a),ch=ref?now[k]-ref[k]:null;
    return `<tr><td style="color:${c}">&#9632; ${n}</td><td>${fmt(now[k])}</td><td>${ch==null?'n/a':(ch>0?'+':'')+fmt(ch)}</td><td>${fmt(lo[k])} <small>${clock(lo.t)}</small></td><td>${fmt(hi[k])} <small>${clock(hi.t)}</small></td></tr>`}).join('');
  const hrs=Math.round(span/360)/10;
  box.innerHTML=`<div class="gc hist"><b>CUSTOMERS WITHOUT POWER, BY GRID</b>
  <div class="hsub">${full(t0)} to ${full(t1)} (${hrs} hours, your local time)</div>
  <div class="htw"><table><tr><th>Grid</th><th>Now</th><th>Change, 30 min</th><th>Low</th><th>High</th></tr>${rows}</table></div>
  <div class="hchart"><div class="hy">${yt.map(v=>`<span style="bottom:${v/top*100}%">${short(v)}</span>`).join('')}</div>
   <div class="hplot"><svg viewBox="0 0 1000 200" preserveAspectRatio="none">${yt.map(v=>`<line class="hg" x1="0" x2="1000" y1="${Y(v)}" y2="${Y(v)}"/>`).join('')}${xt.map(([f])=>`<line class="hg" y1="0" y2="200" x1="${f*1000}" x2="${f*1000}"/>`).join('')}${S.map(([k,,c])=>`<path d="${path(k)}" fill="none" stroke="${c}" stroke-width="2" vector-effect="non-scaling-stroke"/>`).join('')}</svg><i class="hcur"></i></div></div>
  <div class="hx">${xt.map(([f,t])=>`<span style="left:${f*100}%;transform:translateX(-${f*100}%)">${clock(t)}<br>${day(t).replace(/^\w+, /,'')}</span>`).join('')}</div>
  <div class="hread">Point at the chart to read the numbers for any time.</div>
  <small>Up = more customers without power. One customer is a home or business, not one person. A sudden short dip or spike can be a utility feed dropping out or catching up, not a real change. History holds the last 24 hours. This browser keeps its own copy, so a server restart does not clear it here. Breaks in the line are times when no sample was taken.</small></div>`;
  const plot=box.querySelector('.hplot'),cur=box.querySelector('.hcur'),read=box.querySelector('.hread');
  plot.onpointermove=plot.onpointerdown=e=>{const r=plot.getBoundingClientRect(),t=t0+Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*span;
    const p=H.reduce((a,x)=>Math.abs(x.t-t)<Math.abs(a.t-t)?x:a);
    cur.style.display='block';cur.style.left=(p.t-t0)/span*100+'%';
    read.innerHTML=`<b>${full(p.t)}</b> `+S.map(([k,n,c])=>`<span style="color:${c}">${n} ${fmt(p[k])}</span>`).join(' · ')};
}

/* cyber tempo over time: weekly graph with plus/minus, 90-day view and archive, in both cyber boxes */
const TV={'p-ai':'d90','p-cyber':'d90'},TB={};let TDATA=null,TBUSY=false;
function tempoTabs(){
  ['p-ai','p-cyber'].forEach(id=>{const el=$(id);if(!el)return;
    const now=el.innerHTML;
    el.innerHTML=`<div class="stabs">${[['d90','Last 90 days'],['arc','Archive since Oct 1, 2026'],['now','Today\'s detail']].map(([k,n])=>`<button data-k="${k}">${n}</button>`).join('')}</div><div class="snow">${now}</div><div class="slog"></div>`;
    el.querySelectorAll('.stabs button').forEach(b=>b.onclick=()=>{TV[id]=b.dataset.k;tempoShow(id)});
    tempoShow(id)});
  tempoFetch();
}
async function tempoFetch(){
  if(TBUSY)return;TBUSY=true;
  let d=null;try{d=await J(API+'/api/tempo');if(!d.ok)d=null}catch(e){}
  TBUSY=false;
  if(d)TDATA=d.weeks;else setTimeout(tempoFetch,60000);
  tempoShow('p-ai');tempoShow('p-cyber');
}
function tempoShow(id){
  const el=$(id);if(!el||!el.querySelector('.stabs'))return;
  const v=TV[id];
  el.querySelectorAll('.stabs button').forEach(b=>b.classList.toggle('on',b.dataset.k===v));
  el.querySelector('.snow').style.display=v==='now'?'':'none';
  const box=el.querySelector('.slog');box.style.display=v==='now'?'none':'';
  if(v==='now')return;
  if(!TDATA){box.innerHTML='<div class="gc"><small>Loading the history from CISA. If it is busy, this retries by itself in a minute.</small></div>';return}
  const day=s=>new Date(s+'T12:00:00Z'),dt=(x,y)=>x.toLocaleDateString('en-US',Object.assign({month:'short',day:'numeric',timeZone:'UTC'},y?{year:'numeric'}:{}));
  const add=(d,n)=>new Date(+d+n*864e5),start=day('2026-10-01'),lvl=i=>i>=60?['HIGH','#ff4a3d']:i>=35?['ELEVATED','#ffae2b']:['WATCH','#35e0f0'];
  const ups=l=>l.filter(x=>x.change>0).length,downs=l=>l.filter(x=>x.change<0).length,sign=c=>c>0?'+'+c:String(c),cc=c=>c>0?'#ff4a3d':c<0?'#2bff88':'var(--dim)';
  const block=x=>Math.floor((day(x.start)-start)/864e5/91),blocks=[...new Set(TDATA.map(block))].reverse();
  let W,pick='';
  if(v==='d90'){const keep=add(new Date(),-90);W=TDATA.filter(x=>day(x.end)>=keep)}
  else{const b=blocks.includes(TB[id])?TB[id]:blocks[0];W=TDATA.filter(x=>block(x)===b);
    pick=`<label class="tpick">Period <select>${blocks.map(k=>`<option value="${k}"${k===b?' selected':''}>${dt(add(start,k*91),1)} to ${dt(add(start,k*91+90),1)}</option>`).join('')}</select></label>`}
  const ai=id==='p-ai',n=W.length,last=W[n-1],[ln,lc]=lvl(last.index),X=i=>(i+.5)/n*100;
  const S=ai?[['index','AI-enabled risk','#ffae2b'],['base','Conventional (without the AI setting)','#35e0f0']]:[['index','Cyber threat tempo','#35e0f0']];
  const line=([k,,c])=>`<polyline fill="none" stroke="${c}" stroke-width="2" vector-effect="non-scaling-stroke" points="${W.map((x,i)=>X(i)*10+','+(200-x[k]*2)).join(' ')}"/>`;
  const dots=([k,,c])=>W.map((x,i)=>`<i class="tdot" style="left:${X(i)}%;bottom:${x[k]}%;background:${c}"></i>${k==='index'?`<span class="tval" style="left:${X(i)}%;bottom:${x[k]}%">${x[k]}</span>`:''}`).join('');
  const mxc=Math.max(5,...W.map(x=>Math.abs(x.change)));
  const bars=W.map((x,i)=>`<i class="tb" style="left:${X(i)}%;${x.change>=0?'bottom':'top'}:50%;height:${Math.abs(x.change)/mxc*34}%;background:${cc(x.change)}"></i><span style="left:${X(i)}%;${x.change>=0?'top:52%':'bottom:52%'};color:${cc(x.change)}">${x.change?sign(x.change):'0'}</span>`).join('');
  const xl=W.map((x,i)=>n<=8||(n-1-i)%2===0?`<span style="left:${X(i)}%">${dt(day(x.start))}</span>`:'').join('');
  const cols=ai?['AI-enabled risk','Change','Level','Conventional','AI setting','DHS NTAS points']:['Tempo index','Change','Level','DHS NTAS points','CISA exploited flaws','Industrial vendors','Ransomware-tagged'];
  const cycles=[...new Set(W.map(x=>x.cycle))].reverse();
  const rows=cycles.map(c=>{const l=W.filter(x=>x.cycle===c),first=add(start,(c-1)*21);
    return `<tr class="cyc"><td colspan="${cols.length+1}">Cycle ${c}: ${dt(first)} to ${dt(add(first,20),1)} · ${ups(l)} up, ${downs(l)} down</td></tr>`+[...l].reverse().map(x=>{const [nm,col]=lvl(x.index);
      const rest=ai?[x.base,'+'+x.ai,x.ntas]:[x.ntas,x.flaws,x.industrial,x.ransom];
      return `<tr><td>${dt(day(x.start))} to ${dt(day(x.end))}${x.live?' <small>(this week, live)</small>':''}</td><td>${x.index}</td><td style="color:${cc(x.change)}">${x.change>0?'UP ':x.change<0?'DOWN ':''}${x.change?sign(x.change):'same'}</td><td style="color:${col}">${nm}</td>${rest.map(r=>`<td>${r}</td>`).join('')}</tr>`}).join('')}).join('');
  box.innerHTML=`<div class="gc tlog">${pick}
  <div class="tsum"><span><em style="color:${lc}">${last.index}</em>of 100 · ${ln}${v==='arc'?' at end of period':' now'}</span><span><em style="color:${cc(last.change)}">${sign(last.change)}</em>vs the week before</span><span><em>${ups(W)}</em>upshifts</span><span><em>${downs(W)}</em>downshifts</span></div>
  <div class="hsub">${dt(day(W[0].start),1)} to ${dt(day(last.end),1)} · ${S.map(([,nm,c])=>`<span style="color:${c}">&#9632; ${nm}</span>`).join(' &nbsp; ')}</div>
  <div class="hchart"><div class="hy">${[0,35,60,100].map(y=>`<span style="bottom:${y}%">${y}</span>`).join('')}</div>
   <div class="hplot"><svg viewBox="0 0 1000 200" preserveAspectRatio="none">${[0,100].map(y=>`<line class="hg" x1="0" x2="1000" y1="${200-y*2}" y2="${200-y*2}"/>`).join('')}<line class="hg band" x1="0" x2="1000" y1="130" y2="130" style="stroke:#ffae2b"/><line class="hg band" x1="0" x2="1000" y1="80" y2="80" style="stroke:#ff4a3d"/>${S.map(line).join('')}</svg>${S.map(dots).join('')}</div></div>
  <div class="tlabel">Plus / minus from the week before</div>
  <div class="tbars"><div class="tzero"></div>${bars}</div>
  <div class="hx">${xl}</div>
  <div class="hread">Point at or tap a week to read it.</div>
  <div class="htw"><table><tr><th>Week</th>${cols.map(c=>`<th>${c}</th>`).join('')}</tr>${rows}</table></div>
  <small>Built only from CISA and DHS NTAS, plus your two settings (+15 conflict, +20 AI), applied to every week. Past weeks are rebuilt from CISA's dated catalog, not recorded at the time. Dashed lines: 35 is ELEVATED, 60 is HIGH. This tracks conditions; it is not the probability of an attack. Sources: ${A('https://www.cisa.gov/known-exploited-vulnerabilities-catalog','CISA KEV')}, ${A('https://www.cisa.gov/news-events/cybersecurity-advisories','CISA advisories')}, ${A('https://www.dhs.gov/national-terrorism-advisory-system','DHS NTAS')}.</small></div>`;
  const sel=box.querySelector('select');if(sel)sel.onchange=()=>{TB[id]=+sel.value;tempoShow(id)};
  const plot=box.querySelector('.hplot'),read=box.querySelector('.hread');
  plot.onpointermove=plot.onpointerdown=e=>{const r=plot.getBoundingClientRect(),x=W[Math.max(0,Math.min(n-1,Math.floor((e.clientX-r.left)/r.width*n)))];
    read.innerHTML=`<b>${dt(day(x.start))} to ${dt(day(x.end),1)}</b> · ${S.map(([k,nm,c])=>`<span style="color:${c}">${nm} ${x[k]}</span>`).join(' · ')} · <span style="color:${cc(x.change)}">${x.change?sign(x.change):'no change'}</span>`};
}

/* ---------------- SHTF WATCH ---------------- */
/* state cyber emergencies: red banner for Kansas on every tab, full list under the SHTF tripwires */
async function emergLoad(){
  let d=null;try{d=await J(API+'/api/cyber_emergencies');if(!d.ok)d=null}catch(e){}
  let box=$('w-emerg');if(!box){box=document.createElement('div');box.id='w-emerg';$('w-trips').after(box)}
  let bar=$('emerg-bar');if(!bar){bar=document.createElement('div');bar.id='emerg-bar';bar.style.cssText='background:#3a0b08;border:1px solid #ff4a3d;color:#ffd6d2;padding:8px 14px;font-weight:700;cursor:pointer';document.querySelector('.ticker').before(bar);
    bar.onclick=()=>{const b=[...document.querySelectorAll('#tabs button')].find(x=>x.textContent.trim().toLowerCase()==='shtf watch');if(b){b.click();setTimeout(()=>$('w-emerg').scrollIntoView(),600)}}}
  if(!d){bar.style.display='none';box.innerHTML='<div class="gc"><b>STATE CYBER EMERGENCIES</b><br><small>This list could not be loaded. That does not mean there are none.</small></div>';return}
  const nice=s=>new Date(s+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
  const home=d.rows.find(x=>x.home&&x.status!=='past');
  bar.style.display=home?'':'none';
  if(home)bar.textContent='CRITICAL: '+home.state+' cyber disaster emergency, in force through '+nice(home.through)+'. Tap for details.';
  const tag=x=>x.status==='past'?['END DATE PASSED, CHECK FOR RENEWAL','#8aa0a8']:x.home?['CRITICAL, YOUR STATE','#ff4a3d']:x.status==='last_day'?['END DATE IS TODAY','#ffae2b']:['IN FORCE','#ffae2b'];
  box.innerHTML='<div class="gc"><b>STATE CYBER EMERGENCIES</b>'+d.rows.map(x=>{const [t,c]=tag(x);return `<div style="border-left:3px solid ${c};padding:4px 0 4px 10px;margin:8px 0"><b>${esc(x.state)}</b> <span style="color:${c}">${t}</span><br>Gov. ${esc(x.gov)}, declared ${nice(x.start)}; ${x.approx?'runs to about ':'through '}${nice(x.through)} (${esc(x.term)}).<br>${esc(x.why)}<br><small>${A(x.url,x.src)}</small></div>`}).join('')
   +`<small>Hand-checked ${nice(d.checked)}. It does not update itself, so check the headlines below for new declarations. These are state declarations, and they do not change the grid tripwire level or send phone alerts.</small>`
   +(d.news.length?'<br><br><b>HEADLINES (not verified)</b><br>'+d.news.map(n=>`<div><small>${A(n.link,n.title)}</small></div>`).join(''):'')+'</div>';
}
setTimeout(emergLoad,1500);setInterval(emergLoad,1800000);
async function watchLoad(){
  let d=null;try{d=await J(API+'/api/watch');if(!d.ok)d=null}catch(e){}
  const tag=$('w-tag');
  if(!d){tag.className='tag gray';tag.textContent='NO DATA';$('w-sum').innerHTML='<div class="gc"><b>Watch feed unavailable right now</b></div>';return}
  tag.className='tag';tag.style.color=WC[d.level];tag.textContent=d.label;
  $('w-sum').innerHTML=`<div class="gc"><div class="r"><span>Phone alerts</span><span style="color:${d.alerts_on?'#2bff88':'#ffae2b'}">${d.alerts_on?'ON (ntfy)':'OFF: set NTFY_TOPIC on the server'}</span></div>
  <div class="r"><span>Alerts sent today / daily cap</span><span>${d.sent_today} / ${d.cap}</span></div>
  <div class="r"><span>Last check</span><span>${esc(new Date(d.updated).toLocaleTimeString())}</span></div>
  <small>Checked every 5 minutes. Phone alerts go out only at SHTF level (a major failure). WARNING and WATCH show here but stay quiet. Internet and cell rows are display only. <a href="${API}/api/watch/test" target="_blank" rel="noopener">Send a test alert</a></small></div>`;
  const doms={cascade:'CASCADE SIGNATURES',power:'POWER',home:'HOME AREA (DERBY, KANSAS)',national:'NATIONAL ALERTS (DHS AND FEMA)',connectivity:'INTERNET AND CELL (DISPLAY ONLY)'};
  let h='';
  Object.keys(doms).forEach(k=>{const rows=d.trips.filter(t=>t.domain===k);if(!rows.length)return;
    h+=`<div class="gc"><b>${doms[k]}</b>`+rows.map(t=>`<div class="r"><span><i class="sw" style="display:inline-block;width:10px;height:10px;background:${t.nodata?'#9aa5ad':WC[t.lvl]};margin-right:6px"></i>${esc(t.name)}<br><small>${esc(t.detail)}</small></span><span style="color:${t.nodata?'#9aa5ad':WC[t.lvl]}">${t.nodata?'NO DATA':WL[t.lvl]}</span></div>`).join('')+'</div>'});
  $('w-trips').innerHTML=h;
  drawHist(keepHist(d.history||[]));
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
let connShown=false;
async function connLoad(){
  connInit();
  if(!connShown){ // never leave the tab blank: say it is loading and show carrier traffic as soon as it arrives
    $('c-cards').innerHTML='<div class="gc" id="c-load"><b>LOADING</b><small>Checking the main internet feed, then the Cloudflare backup if needed. The first load can take a minute or two.</small></div>';
    J(API+'/api/carrier_radar').then(k=>{const l=$('c-load');if(!l||!k.ok)return;l.insertAdjacentHTML('afterend','<div class="gc"><b>CARRIER TRAFFIC · CLOUDFLARE RADAR</b>'+k.carriers.map(c=>'<div class="r"><span>'+esc(c.name)+'</span><span>'+(c.ratio==null?'NO DATA':Math.round(c.ratio*100)+'% of normal')+'</span></div>').join('')+'</div>')}).catch(()=>{})}
  const soft=u=>J(API+u).catch(()=>null),pO=soft('/api/outages'),pN=soft('/api/outage_news'),pK=soft('/api/carrier_radar');
  let d=null;try{d=await J(API+'/api/connectivity');if(!d.ok)d=null}catch(e){}
  let why='';if(!d){try{const r=await J(API+'/api/connectivity_radar');if(r.ok){d=r}else why=r.needs_token?'No Cloudflare key is set in Render.':(r.error||'no answer')}catch(e){why='The request timed out or failed.'}}
  connShown=true;
  const rad=!!(d&&d.src==='radar');
  CD=d;const tag=$('c-tag');
  let ob='';try{const o=await pO;
    if(o.needs_token)ob='';
    else if(!o.ok)ob='<div class="gc"><b>BACKUP OUTAGE LIST (CLOUDFLARE RADAR)</b><small>Unavailable right now.</small></div>';
    else ob='<div class="gc"><b>US OUTAGES, LAST 7 DAYS (CLOUDFLARE RADAR)</b>'+(o.events.length?o.events.slice(0,8).map(e=>'<div class="r"><span>'+esc(e.type||'Outage')+(e.cause?' · '+esc(e.cause):'')+(e.ongoing?' · ONGOING':'')+'<br><small>'+esc(e.desc)+'</small></span><span>'+(e.start?esc(new Date(e.start).toLocaleDateString()):'')+'</span></div>').join(''):'<div class="r"><span>None listed</span><span></span></div>')+'<small>Source: '+A('https://radar.cloudflare.com/outage-center','Cloudflare Radar Outage Center')+'</small></div>';}catch(e){}
  let nb='';try{const n=await pN;
    if(n.ok)nb='<div class="gc"><b>OUTAGE HEADLINES, LAST 2 DAYS (GOOGLE NEWS)</b>'+(n.items.length?n.items.slice(0,8).map(x=>'<div class="r"><span>'+A(x.link,x.title)+'<br><small>'+esc(x.source)+'</small></span><span>'+(x.date?esc(new Date(x.date).toLocaleDateString()):'')+'</span></div>').join(''):'<div class="r"><span>No outage headlines found</span><span></span></div>')+'<small>News reports, not measurements. Headlines can lag an outage or cover a local issue. Use them as a second check on the numbers above.</small></div>';
    else nb='<div class="gc"><b>OUTAGE HEADLINES (GOOGLE NEWS)</b><small>Unavailable right now.</small></div>'}catch(e){}
  ob+=nb;
  let cb='';try{const k=await pK;
    if(k.needs_token)cb='';
    else if(!k.ok)cb='<div class="gc"><b>CARRIER TRAFFIC (CLOUDFLARE RADAR)</b><small>Unavailable right now ('+esc(k.error||'no answer')+'). This is not a sign that carriers are normal.</small></div>';
    else cb='<div class="gc"><b>CARRIER TRAFFIC · LIVE (CLOUDFLARE RADAR)</b>'+k.carriers.map(c=>{const col=MC[c.lvl];return '<div class="r"><span>'+esc(c.name)+' <small>AS'+c.asn+'</small></span><span style="color:'+(c.ratio==null?'#8aa0a6':col)+'">'+(c.ratio==null?'NO DATA':Math.round(c.ratio*100)+'% of normal')+'</span></div>'}).join('')+'<small>Compares each carrier\'s recent web traffic with the same hours on the previous six days. A big drop can mean a network outage. Quiet hours and holidays can also lower it, so use it with the measurement feed above and the news headlines. Backup source for when the main feed has no data for a carrier.</small></div>'}catch(e){}
  ob=(rad?'':cb)+ob;
  const lim='<div class="gc"><b>WHAT THIS TAB CANNOT SEE</b><small>It sees whole states and whole carrier networks becoming unreachable. It cannot see a single tower, a neighborhood, or weak signal. Missing data is shown as NO DATA, never as normal. Only big outages show up here.</small></div>';
  if(!d){tag.className='tag gray';tag.textContent='NO DATA';
    $('c-cards').innerHTML='<div class="gc"><b>INTERNET MEASUREMENT FEED UNAVAILABLE</b><div class="r"><span>Source</span><span>IODA (Georgia Tech)</span></div><small>The feed is down or slow right now. Cloudflare backup: '+esc(why)+' The page retries automatically. This is not a sign that everything is working.</small></div>'+ob+lim;connDraw();return}
  const worst=Math.max(d.us_lvl,...d.carriers.map(c=>c.lvl),...d.states.map(s=>s.lvl>=2?2:0));
  tag.className='tag';tag.style.color=MC[worst];tag.textContent=['NORMAL','ELEVATED','HIGH','SEVERE'][worst];
  const miss=(d.us==null?1:0)+d.carriers.filter(c=>c.national==null).length;
  if(worst===0&&miss){tag.style.color='#8aa0a6';tag.textContent='PARTIAL DATA ('+miss+' MISSING)'}
  const p=v=>v==null?'n/a':Math.round(v*100)+'%';
  const bad=d.states.filter(s=>s.lvl>=1).sort((a,b)=>a.net-b.net);
  let h=rad?'<div class="gc" style="border-left:3px solid #ffae2b"><b>BACKUP SOURCE IN USE</b><small>The main measurement feed (IODA, Georgia Tech) is not answering, so these numbers come from Cloudflare Radar web traffic. They compare recent traffic with the same hours on the previous six days. Read '+(d.fetched?new Date(d.fetched).toLocaleTimeString():'recently')+'. They are a different measure, so quiet hours or holidays can lower them, and small states and carriers are noisier. Treat a dip as a prompt to check the headlines, not as proof of an outage.</small></div>':'';
  h+=`<div class="gc"><b>US INTERNET · LIVE</b><div class="r"><span>Nationwide reachability vs normal</span><span>${p(d.us)}</span></div><div class="r"><span>States below 90% of normal</span><span>${bad.length}</span></div>${bad.length?`<div class="r"><span>Lowest</span><span>${bad.slice(0,5).map(s=>esc(s.st)+' '+p(s.net)).join(' · ')}</span></div>`:''}</div>`;
  h+=`<div class="gc"><b>CELL CARRIER NETWORKS · LIVE</b>${d.carriers.map(c=>`<div class="r"><span>${esc(c.name)} <small>AS${c.asn}</small></span><span style="color:${MC[c.lvl]}">${p(c.national)} of normal</span></div>`).join('')}<small>Measures whether each carrier's network can be reached from the internet. It is not tower or signal coverage.</small></div>`;
  const ks=d.states.find(s=>s.st==='KS');
  if(ks)h+=`<div class="gc"><b>KANSAS (HOME AREA)</b><div class="r"><span>Internet</span><span style="color:${MC[ks.lvl]}">${p(ks.net)}</span></div>${d.carriers.map(c=>`<div class="r"><span>${esc(c.name)} in Kansas</span><span>${p(c.states.KS)}</span></div>`).join('')}</div>`;
  h+=`<div class="gc"><b>DETECTED OUTAGES, LAST 24 HOURS</b>${d.events.length?d.events.slice(0,8).map(e=>`<div class="r"><span>${esc(e.name)}</span><span>${e.start?esc(new Date(e.start*1000).toLocaleString()):''}</span></div>`).join(''):'<div class="r"><span>'+(rad?'Not available from the backup source. See the outage list below.':'None detected by IODA')+'</span><span></span></div>'}</div>`;
  h+=`<div class="gc"><small>Cell tower outages by site are published by the FCC only when it activates its disaster reporting system: ${A('https://www.fcc.gov/disaster-information-reporting-system','FCC DIRS')}. Data: ${rad?A('https://radar.cloudflare.com','Cloudflare Radar'):A('https://ioda.inetintel.cc.gatech.edu','IODA, Georgia Tech')}.</small></div>`;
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

/* ---------------- PREDICTIVE PLANNING ---------------- */
const PB={LOW:'#2bff88',GUARDED:'#35e0f0',ELEVATED:'#ffae2b',HIGH:'#ff6a3d',SEVERE:'#ff4a3d'};
const PCL={winter:'Winter storm, ice or deep cold',heat:'Extreme heat and peak demand',tropical:'Hurricane or tropical storm',wind:'Damaging wind, derecho or tornado outbreak'};
async function predLoad(){
  const tag=$('p-tag'),box=$('p-regions');
  if(!box.innerHTML)box.innerHTML='<div class="gc"><b>LOADING</b><small>The first load reads about 30 weather forecast points and can take up to a minute.</small></div>';
  let d=null;try{d=await J(API+'/api/outlook');if(!d.ok)d=null}catch(e){}
  if(!d){tag.className='tag gray';tag.textContent='NO DATA';box.innerHTML='<div class="gc"><b>OUTLOOK UNAVAILABLE</b><small>The weather service did not answer. The page retries automatically. This is not a sign that risk is low.</small></div>';return}
  const R=d.regions,order=['kansas','east','west','texas'];
  const worst=order.map(k=>R[k]).sort((a,b)=>b.score-a.score)[0];
  tag.className='tag';tag.style.color=PB[worst.band];tag.textContent='HIGHEST: '+worst.name.toUpperCase()+' '+worst.band;
  box.innerHTML=order.map(k=>{const r=R[k],c=PB[r.band];
    const ev=Object.entries(r.events).map(([e,n])=>esc(e)+' x'+n).join(' · ')||'none';
    const dr=r.drivers.length?r.drivers.map(x=>esc(x.city)+': '+esc(x.hazard.split(',')[0])+' ('+esc(x.when||'')+')').join('<br>'):'no severe pattern in the 7-day forecast';
    return `<div class="gc"><b>${esc(r.name)}</b><div style="height:8px;background:#0b2a33;margin:6px 0"><div style="height:8px;width:${r.score}%;background:${c}"></div></div>
    <div class="r"><span>Risk index</span><span style="color:${c}">${r.score.toFixed(0)} · ${r.band}</span></div>
    <div class="r"><span>Weather now (active warnings)</span><span>${r.weather_now.toFixed(0)}</span></div>
    <div class="r"><span>Weather ahead (7-day forecast)</span><span>${r.weather_forecast==null?'n/a':r.weather_forecast.toFixed(0)}</span></div>
    <div class="r"><span>Grid stress (outages now)</span><span>${r.grid_stress}</span></div>
    <div class="r"><span>Cyber tempo (national)</span><span>${r.cyber}</span></div>
    <small><b>Active warnings:</b> ${ev}</small><br><small><b>Forecast drivers:</b><br>${dr}</small>
    <small>${r.anchors} of ${r.anchors_expected} forecast points read</small></div>`}).join('');
  const sc=Object.keys(PCL).map(cl=>{const rows=order.map(k=>({n:R[k].name,now:R[k].classes_now[cl],fc:R[k].classes_forecast[cl]})).sort((a,b)=>Math.max(b.now,b.fc)-Math.max(a.now,a.fc));const t=rows[0],m=Math.max(t.now,t.fc);
    const col=m>=60?'#ff4a3d':m>=35?'#ffae2b':m>=10?'#35e0f0':'#2bff88';
    return `<div class="r"><span>${esc(PCL[cl])}<br><small>${m>=10?'Most exposed: '+esc(t.n)+' (warnings '+t.now.toFixed(0)+', forecast '+t.fc+')':'No meaningful signal right now'}</small></span><span style="color:${col}">${m>=60?'HIGH':m>=35?'ELEVATED':m>=10?'WATCH':'LOW'}</span></div>`}).join('');
  $('p-scen').innerHTML=sc+`<div class="r"><span>Cyber attack on grid operations<br><small>Tempo of exploited flaws and advisories, not a forecast of an attack</small></span><span style="color:${d.cyber.index>=60?'#ff4a3d':d.cyber.index>=35?'#ffae2b':'#35e0f0'}">${d.cyber.index>=60?'HIGH':d.cyber.index>=35?'ELEVATED':'WATCH'}</span></div>`;
  $('p-cyber').innerHTML=`<div class="r"><span>Tempo index</span><span>${d.cyber.index} of 100</span></div>`+d.cyber.factors.map(f=>`<div class="r"><span><small>${esc(f)}</small></span><span></span></div>`).join('')+`<small>Sources: ${A('https://www.cisa.gov/known-exploited-vulnerabilities-catalog','CISA KEV')}, ${A('https://www.cisa.gov/news-events/cybersecurity-advisories','CISA advisories')}, ${A('https://www.dhs.gov/national-terrorism-advisory-system','DHS NTAS')}.</small>`;
  const ai=d.cyber,aic=ai.index>=60?'#ff4a3d':ai.index>=35?'#ffae2b':'#35e0f0',aiw=ai.index>=60?'HIGH':ai.index>=35?'ELEVATED':'WATCH';
  const aiBox=$('p-ai');if(aiBox)aiBox.innerHTML=`<div class="r"><span>AI-enabled attack likelihood on infrastructure</span><span style="color:${aic}">${aiw} · ${ai.index} of 100</span></div>
  <div class="r"><span><small>Conventional threat tempo (exploited flaws, advisories, NTAS)</small></span><span>${ai.base}</span></div>
  <div class="r"><span><small>AI uplift (analyst setting)</small></span><span>+${ai.ai_uplift}</span></div>
  <small><b>Why it matters:</b> attackers can use AI to find weaknesses, write malware, craft convincing phishing and chain steps together far faster than before. Work that took skilled teams weeks or months can shrink to hours or minutes, and the same tools lower the skill needed. That cuts the warning time defenders get before an attack on a utility, pipeline or water system. Defenders use AI too, so this is a race, not a one-way risk.<br>
  <b>Evidence:</b> ${A('https://www.cisa.gov/news-events/cybersecurity-advisories/aa24-038a','CISA says Chinese Volt Typhoon actors pre-positioned inside US critical infrastructure')}; ${A('https://www.anthropic.com/news/disrupting-AI-espionage','Anthropic reported a largely AI-run espionage campaign')}. Your own CISA and NTAS panels on this dashboard show the current alert level.<br>
  <b>Limit:</b> the uplift is a judgment setting, not a measured probability. No one can publish a reliable likelihood of an attack. In the model it raises the cyber factor in all four regions and makes a cyber-plus-weather event show up sooner.</small>`;
  tempoTabs();
  terrorPanels();

  (function(){
    const stg=rStore();let prep=2;try{const v=stg&&stg.getItem('oisac_prep_v1');if(v)prep=Math.max(0.5,+v||2)}catch(e){}
    const K=R.kansas,fmt=h=>h<1?'under 1 hour':h<48?'about '+Math.round(h)+' hours':'about '+(h/24).toFixed(1)+' days',DRIVE=7.8;
    const rows=Object.keys(PCL).map(cl=>{const L=(K.lead||{})[cl],now=K.classes_now[cl]||0;let t,col,v;
      if(now>=20){t='Active weather warnings in the Kansas area right now';col=now>=50?'#ff4a3d':'#ffae2b';v=now>=50?'ACT NOW':'IN EFFECT'}
      else if(L){const h=L.hours;t=(h<1?'Starting now':'Starts in '+fmt(h))+' ('+esc(L.when||'')+', '+esc(L.where)+')';v=h<prep?'ACT NOW':h<prep+DRIVE?'TIGHT':'TIME TO PREPARE';col=h<prep?'#ff4a3d':h<prep+DRIVE?'#ffae2b':'#35e0f0'}
      else{t='Nothing meaningful in the 7-day forecast';col='#2bff88';v='NO SIGNAL'}
      const oth=['east','west','texas'].filter(k=>(R[k].lead||{})[cl]).map(k=>{const o=R[k].lead[cl];return esc(R[k].name)+': '+esc(o.where)+' in '+fmt(o.hours)}).join('; ');
      return `<div class="r"><span>${esc(PCL[cl])}<br><small>${t}${oth?'<br>Elsewhere: '+oth:''}</small></span><span style="color:${col}">${v}</span></div>`}).join('');
    $('p-time').innerHTML=`<div class="r"><span>Time you need to load and be on the road<br><small>Change it to match how fast your group can really leave</small></span><span><input id="p-prep" type="number" min="0.5" step="0.5" value="${prep}" style="width:60px;background:#06141b;color:#cfeff5;border:1px solid #1d4a57;padding:2px"> hours</span></div>
    <div class="r"><span>Time to reach Marshall after leaving<br><small>Route 1 through Springfield, about 7.8 hours of driving to 393 Only Us Ln without stops</small></span><span>${DRIVE} hours</span></div>
    <div class="r"><span><b>Total from decision to arrival</b></span><span>${(prep+DRIVE).toFixed(1)} hours</span></div>
    <h2 style="margin-top:10px">WEATHER THREATS, WARNING TIME</h2>${rows}
    <h2 style="margin-top:10px">NO-WARNING THREATS</h2>
    <div class="r"><span>Grid cascade or large outage<br><small>Develops in minutes to hours. The grid tripwires on SHTF Watch show it once it starts, not before.</small></span><span style="color:#ff4a3d">NO LEAD TIME</span></div>
    <div class="r"><span>Cyberattack on infrastructure<br><small>Access can be in place for months, but the trigger is not announced. AI shortens set-up from weeks to hours.</small></span><span style="color:#ff4a3d">NO LEAD TIME</span></div>
    <small><b>How to read this:</b> ACT NOW means the weather starts sooner than your load time. TIGHT means it starts before you could finish loading and driving to Marshall. TIME TO PREPARE means you have room. Start times come from the National Weather Service forecast periods in the Kansas area and are only as good as the forecast, which is less reliable beyond 3 days. For no-warning threats the only protection is staying ready all the time, so the vehicles stay fueled and the totes packed. Warning time for tornadoes and derechos is usually hours or less, so that row will often show a short time or none.</small>`;
    const inp=$('p-prep');if(inp)inp.onchange=()=>{try{stg&&stg.setItem('oisac_prep_v1',String(Math.max(0.5,+inp.value||2)))}catch(e){}predLoad()};
  })();
  const kb=R.kansas.band,lv={LOW:0,GUARDED:1,ELEVATED:2,HIGH:3,SEVERE:4}[kb];
  const steps=[
   ['Any time','Keep phones, power banks and cold-weather gear charged and ready. Know the route and supplies in your Derby to Marshall evacuation plan.'],
   ['GUARDED','Review the 7-day forecast. Top off vehicle fuel and refill drinking water. Check generator fuel and carbon monoxide alarms.'],
   ['ELEVATED','Stage water, food, medicine, cash and fuel for at least 4 days. Charge everything before the weather arrives. Decide your stay or go point now.'],
   ['HIGH','Act on the plan: fill all fuel, prepare to leave early if a long outage is likely, and tell family where you will be.'],
   ['SEVERE','Execute the stay or evacuate decision. Do not wait for the power to fail.']];
  $('p-plan').innerHTML=`<div class="r"><span>Kansas area now</span><span style="color:${PB[kb]}">${kb}</span></div>`+steps.map((s,i)=>`<div class="r"><span><b${(i===0||i===lv+0)?'':''}>${s[0]}</b><br><small>${esc(s[1])}</small></span><span>${i>0&&i===lv?'YOU ARE HERE':''}</span></div>`).join('')+'<small>General preparedness prompts, not emergency instructions. Follow local officials and your own readiness plan.</small>';
  $('p-method').innerHTML=`<small>This is a rule-based index, not a calibrated probability, and it does not predict how many days an outage will last. It looks for the conditions behind past long regional outages: ice and deep cold, hurricanes, derechos and heat that push the grid, plus weakness already showing in the grid and a busy cyber threat picture.<br><br>
  Weather now counts active National Weather Service warnings and watches by region, weighted by severity and number of zones. Weather ahead reads the 7-day forecast text and temperatures for ${d.forecast_points} points across the four regions. Grid stress uses the current outage tripwires from the SHTF Watch tab. Cyber tempo is shared by every region and includes an AI uplift, because AI shortens how fast an attack can be prepared.<br><br>
  Risk index = 50% worst weather signal + 30% grid stress + 20% cyber tempo, plus 15 if bad weather and grid stress show up together. Bands: below 20 LOW, 20 to 39 GUARDED, 40 to 59 ELEVATED, 60 to 79 HIGH, 80 and up SEVERE. Forecasts beyond 3 days are less reliable. Substation, fuel and pipeline conditions are not public, so they are not in the model. Weather data: ${A('https://www.weather.gov','National Weather Service')}. Updated every hour.</small>`;
}

/* ---------------- TERRORISM RISK: two separate ratings ---------------- */
const TE_N={state:['p-tst','STATE-SPONSORED TERRORISM RISK','#ff6a3d'],domestic:['p-tdom','DOMESTIC TERRORISM RISK','#b48cff']};
const TEV={state:'d90',domestic:'d90'},TEB={};let TE=null,TEB_ON=false;
function terrorPanels(){
  if(!$('p-tst')){const after=$('p-ai').closest('article');after.insertAdjacentHTML('afterend',Object.values(TE_N).map(([id,n])=>`<article class="p"><h2>${n}</h2><div id="${id}"><small>Loading Justice Department cases. The first load can take a minute.</small></div></article>`).join(''))}
  if(!$('p-rw'))$('p-tdom').closest('article').insertAdjacentHTML('afterend','<article class="p"><h2>IRAN RETALIATION WATCH</h2><div id="p-rw"><small>Checking headlines.</small></div></article>');
  terrorFetch();rwFetch();
}
async function terrorFetch(){
  if(TEB_ON)return;TEB_ON=true;let d=null;try{d=await J(API+'/api/terror');if(!d.ok)d=null}catch(e){}TEB_ON=false;
  if(d){TE=d;Object.keys(TE_N).forEach(terrorShow)}
  else{if(!TE)Object.values(TE_N).forEach(([id])=>{$(id).innerHTML='<div class="gc"><b>NO DATA</b><small>The Justice Department list could not be read. This retries in a minute. It is not a sign that risk is low.</small></div>'});setTimeout(terrorFetch,60000)}
}
setInterval(()=>{if($('p-tst')&&!$('v-pred').classList.contains('hide'))terrorFetch()},1800000);
function terrorShow(k){
  const [id,,color]=TE_N[k],box=$(id),T=TE.tracks[k],v=TEV[k];
  const day=s=>new Date(s+'T12:00:00Z'),dt=(x,y)=>x.toLocaleDateString('en-US',Object.assign({month:'short',day:'numeric',timeZone:'UTC'},y?{year:'numeric'}:{}));
  const add=(d,n)=>new Date(+d+n*864e5),start=day('2026-10-01'),lvl=i=>i>=60?['HIGH','#ff4a3d']:i>=35?['ELEVATED','#ffae2b']:['WATCH','#35e0f0'];
  const sign=c=>c>0?'+'+c:String(c),cc=c=>c>0?'#ff4a3d':c<0?'#2bff88':'var(--dim)';
  const cur=T.weeks[T.weeks.length-1],[ln,lc]=lvl(cur.index),nd=T.next_if_quiet-cur.index;
  const block=x=>Math.floor((day(x.start)-start)/864e5/91),blocks=[...new Set(T.weeks.map(block))].reverse();
  const tabs=`<div class="stabs">${[['d90','Last 90 days'],['arc','Archive since Oct 1, 2026'],['now',"Today's detail"]].map(([t,n])=>`<button data-k="${t}"${t===v?' class="on"':''}>${n}</button>`).join('')}</div>`;
  const srcs=s=>s.map(x=>A(x[1],x[0])).join(' · ');
  const ev=(x,tag)=>`<div class="r"><span><small><b>${dt(day(x.d),1)}</b>${x.t.length>1?' <span style="color:#ffd75e">[BOTH]</span>':''} ${esc(x.text)}<br>${srcs(x.src)}</small></span><span><small>${tag}</small></span></div>`;
  let body='';
  if(v==='now'){
    body=`<div class="r"><span>Rating now</span><span style="color:${lc}">${ln} · ${cur.index} of 100</span></div>
    <div class="r"><span><small>New Justice Department arrests and charges, last 4 weeks</small></span><span>${cur.cases}</span></div>
    <div class="r"><span><small>Confirmed attacks or plots, last 4 weeks (hand-checked)</small></span><span>${cur.events}</span></div>
    ${k==='state'?`<div class="r"><span><small>Iran war and renewed strikes (judgment setting)</small></span><span>+${cur.setting}</span></div>`:''}
    <div class="r"><span><small>DHS terrorism advisory points</small></span><span>${cur.ntas}</span></div>
    <h2 style="margin-top:10px">THE NEXT 7 DAYS</h2>
    <div class="r"><span>If nothing new is reported<br><small>Older items age out of the 4-week window</small></span><span style="color:${cc(nd)}">${T.next_if_quiet} (${nd?sign(nd):'no change'})</span></div>
    ${T.ahead.map(a=>`<div class="r"><span><small><b style="color:${a[0]==='+'?'#ff4a3d':'#2bff88'}">${a[0]==='+'?'PUSHES UP':'HOLDS DOWN'}</b> ${esc(a[1])} ${A(a[3],a[2])}</small></span><span></span></div>`).join('')}
    <h2 style="margin-top:10px">EVIDENCE: ATTACKS AND PLOTS</h2>${T.events.map(x=>ev(x,'counted')).join('')||'<small>None on the checked list.</small>'}${T.watch.map(x=>ev(x,'not counted')).join('')}
    <small>This list was checked by hand ${dt(day(TE.events_checked),1)} and does not update itself. It is not complete.</small>
    <h2 style="margin-top:10px">EVIDENCE: ARRESTS AND CHARGES</h2><div style="max-height:320px;overflow:auto">${T.cases.map(c=>`<div class="r"><span><small><b>${dt(day(c.d))}</b>${c.notes.includes('both')?' <span style="color:#ffd75e">[BOTH]</span>':''}${c.notes.includes('foreign-inspired')?' <span style="color:#35e0f0">[foreign-inspired]</span>':''} ${A(c.url,c.title)}</small></span><span></span></div>`).join('')}</div>`;
  }else{
    let W,pick='';
    if(v==='d90'){const keep=add(new Date(),-90);W=T.weeks.filter(x=>day(x.end)>=keep)}
    else{const b=blocks.includes(TEB[k])?TEB[k]:blocks[0];W=T.weeks.filter(x=>block(x)===b);
      pick=`<label class="tpick">Period <select>${blocks.map(q=>`<option value="${q}"${q===b?' selected':''}>${dt(add(start,q*91),1)} to ${dt(add(start,q*91+90),1)}</option>`).join('')}</select></label>`}
    const n=W.length,last=W[n-1],[an,ac]=lvl(last.index),X=i=>(i+.5)/n*100,mx=Math.max(5,...W.map(x=>Math.abs(x.change)));
    const line=`<polyline fill="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke" points="${W.map((x,i)=>X(i)*10+','+(200-x.index*2)).join(' ')}"/>`;
    const dots=W.map((x,i)=>`<i class="tdot" style="left:${X(i)}%;bottom:${x.index}%;background:${color}"></i><span class="tval" style="left:${X(i)}%;bottom:${x.index}%">${x.index}</span>`).join('');
    const bars=W.map((x,i)=>`<i class="tb" style="left:${X(i)}%;${x.change>=0?'bottom':'top'}:50%;height:${Math.abs(x.change)/mx*34}%;background:${cc(x.change)}"></i><span style="left:${X(i)}%;${x.change>=0?'top:52%':'bottom:52%'};color:${cc(x.change)}">${x.change?sign(x.change):'0'}</span>`).join('');
    const xl=W.map((x,i)=>n<=8||(n-1-i)%2===0?`<span style="left:${X(i)}%">${dt(day(x.start))}</span>`:'').join('');
    const cols=['Rating','Change','Level','New cases (4 wk)','Attacks/plots (4 wk)'].concat(k==='state'?['Iran setting']:[],['DHS points']);
    const rows=[...new Set(W.map(x=>x.cycle))].reverse().map(c=>{const l=W.filter(x=>x.cycle===c),f=add(start,(c-1)*21);
      return `<tr class="cyc"><td colspan="${cols.length+1}">Cycle ${c}: ${dt(f)} to ${dt(add(f,20),1)} · ${l.filter(x=>x.change>0).length} up, ${l.filter(x=>x.change<0).length} down</td></tr>`+[...l].reverse().map(x=>{const [m,col]=lvl(x.index);
        return `<tr><td>${dt(day(x.start))} to ${dt(day(x.end))}${x.live?' <small>(this week, live)</small>':''}</td><td>${x.index}</td><td style="color:${cc(x.change)}">${x.change>0?'UP ':x.change<0?'DOWN ':''}${x.change?sign(x.change):'same'}</td><td style="color:${col}">${m}</td><td>${x.cases}</td><td>${x.events}</td>${k==='state'?`<td>+${x.setting}</td>`:''}<td>${x.ntas}</td></tr>`}).join('')}).join('');
    body=`${pick}<div class="tsum"><span><em style="color:${ac}">${last.index}</em>of 100 · ${an}${v==='arc'?' at end of period':' now'}</span><span><em style="color:${cc(last.change)}">${sign(last.change)}</em>vs the week before</span><span><em>${W.filter(x=>x.change>0).length}</em>upshifts</span><span><em>${W.filter(x=>x.change<0).length}</em>downshifts</span></div>
    <div class="hsub">${dt(day(W[0].start),1)} to ${dt(day(last.end),1)} · <span style="color:${color}">&#9632; Rating</span></div>
    <div class="hchart"><div class="hy">${[0,35,60,100].map(y=>`<span style="bottom:${y}%">${y}</span>`).join('')}</div>
    <div class="hplot"><svg viewBox="0 0 1000 200" preserveAspectRatio="none">${[0,100].map(y=>`<line class="hg" x1="0" x2="1000" y1="${200-y*2}" y2="${200-y*2}"/>`).join('')}<line class="hg band" x1="0" x2="1000" y1="130" y2="130" style="stroke:#ffae2b"/><line class="hg band" x1="0" x2="1000" y1="80" y2="80" style="stroke:#ff4a3d"/>${line}</svg>${dots}</div></div>
    <div class="tlabel">Plus / minus from the week before</div><div class="tbars"><div class="tzero"></div>${bars}</div><div class="hx">${xl}</div>
    <div class="hread">Point at or tap a week to read it.</div><div class="htw"><table><tr><th>Week</th>${cols.map(c=>`<th>${c}</th>`).join('')}</tr>${rows}</table></div>`;
    box._W=W;
  }
  box.innerHTML=tabs+`<div class="gc tlog">${body}<small><b>What this is:</b> a count of reported cases, confirmed attacks and plots${k==='state'?', plus a setting for the Iran war':''}. It is not the probability of an attack. Charges can come months after the events, one event can appear both as a case and as an attack or plot, and the point values are judgment calls not tested against past years. Dashed lines: 35 is ELEVATED, 60 is HIGH. [BOTH] means the item counts in both terrorism ratings.${TE.stale?' The case list is an older saved copy.':''}</small></div>`;
  box.querySelectorAll('.stabs button').forEach(b=>b.onclick=()=>{TEV[k]=b.dataset.k;terrorShow(k)});
  const sel=box.querySelector('select');if(sel)sel.onchange=()=>{TEB[k]=+sel.value;terrorShow(k)};
  const plot=box.querySelector('.hplot');if(plot){const read=box.querySelector('.hread');plot.onpointermove=plot.onpointerdown=e=>{const W=box._W,r=plot.getBoundingClientRect(),x=W[Math.max(0,Math.min(W.length-1,Math.floor((e.clientX-r.left)/r.width*W.length)))];read.innerHTML=`<b>${dt(day(x.start))} to ${dt(day(x.end),1)}</b> · <span style="color:${color}">${x.index}</span> · <span style="color:${cc(x.change)}">${x.change?sign(x.change):'no change'}</span>`}}
}

/* ---------------- IRAN RETALIATION WATCH ---------------- */
let RWB=false,RW=null;
async function rwFetch(){
  if(RWB)return;RWB=true;let d=null;try{d=await J(API+'/api/iranwatch')}catch(e){}RWB=false;
  const box=$('p-rw');if(!box)return;
  if(d)RW=d;
  if(!RW){box.innerHTML='<div class="gc"><b>NO DATA</b><small>The watch could not be reached. This retries in a minute. It is not a sign that risk is low.</small></div>';setTimeout(rwFetch,60000);return}
  const day=s=>new Date(s+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
  const col=['var(--dim)','#ffd75e','#ffae2b','#ff6a3d','#ff4a3d'],srcs=s=>s.map(x=>A(x.url,x.name)).join(' · ');
  const live=d&&d.ok&&!d.stale,n=RW.now,name=n?RW.stages[n-1].name:'No confirmed item in the last 30 days';
  const rows=RW.stages.map(s=>`<div style="border-left:4px solid ${s.recent?col[s.n]:'#1f3b44'};padding:6px 0 6px 10px;margin:8px 0">
    <div class="r"><span><b>STAGE ${s.n}: ${esc(s.name.toUpperCase())}</b><br><small>${esc(s.what)}</small></span><span style="color:${s.recent?col[s.n]:'var(--dim)'}">${s.recent?'MET':s.last?'MET EARLIER':live?'NONE CONFIRMED':'NOT CHECKED'}</span></div>
    ${s.hits.map(h=>`<div class="r"><span><small><b>${day(h.d)}</b> ${esc(h.title)}<br>${srcs(h.src)} · ${esc(h.how)}</small></span><span></span></div>`).join('')}
    ${s.unconfirmed.map(h=>`<div class="r"><span><small><b style="color:#ffd75e">UNCONFIRMED, not counted</b> ${esc(h.title)}<br>${srcs(h.src)}</small></span><span></span></div>`).join('')}</div>`).join('');
  box.innerHTML=`<div class="gc tlog"><div class="tsum"><span><em style="color:${col[n]}">${n} of 4</em>${esc(name)}</span></div>
    <small>${live?`Headlines checked ${new Date(RW.checked*1000).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})} · ${RW.answered} of ${RW.total} news and government feeds answered${RW.searched<RW.searches?` · <span style="color:#ffd75e">News search answered ${RW.searched} of ${RW.searches}, so coverage is thinner</span>`:''}`:'<b style="color:#ff4a3d">LIVE CHECK FAILED.</b> Showing confirmed items only. Do not read a quiet stage as all clear.'}${RW.justice_ok?'':' · Justice Department list not read'}</small>
    ${rows}<h2 style="margin-top:10px">BACKGROUND, NOT COUNTED</h2>${RW.notes.map(x=>`<div class="r"><span><small>${esc(x.text)} ${A(x.url,x.name)}</small></span><span></span></div>`).join('')}
    <small><b>What this is:</b> the highest stage reported in the last 30 days. It is not a probability, and it cannot detect or count sleeper cells. Automatic items are matched by headline wording and can be wrong or missed, so open the sources. A stage needs three outlets on the same story or a government source. The watch has no end date.${RW.saved?'':' Items found automatically are not saved permanently and can drop off when the server restarts.'}</small></div>`;
}
setInterval(()=>{if($('p-rw')&&!$('v-pred').classList.contains('hide'))rwFetch()},600000);


/* ---------------- FAMILY READINESS ---------------- */
const RD=[
['any','ANY TIME','LOW, below 20','#2bff88',['Phones, power banks, flashlights and batteries charged and stored together','44 gallons of water (4 days for 11) and a way to filter or purify more','Printed Derby to Marshall route, contacts and medical info for everyone','Cash in small bills, a gas can, vehicles kept above half a tank','Battery or hand-crank radio; smoke and carbon monoxide alarms tested','Offline maps and key documents on phones and on paper','Meeting point and an out-of-area contact that everyone knows']],
['guarded','GUARDED','risk 20 to 39','#35e0f0',['Read the 7-day forecast and the dashboard once a day','Top off vehicle fuel; refill every water container','Check generator fuel, cords and ventilation (never run indoors or in a garage)','Charge power banks and devices']],
['elevated','ELEVATED','risk 40 to 59','#ffae2b',['Stage 4 days of water, food, medicine, cash and fuel','Fill bathtubs or tubs for flushing and washing','Charge everything before the weather arrives','Decide your stay-or-go trigger now: what makes you leave?','Tell neighbors and relatives the plan; check on elderly neighbors']],
['high','HIGH','risk 60 to 79','#ff6a3d',['Fill every fuel tank and can','Pack vehicles: medicine, documents, water, food, warm clothing, bedding','Prepare to leave early if a long outage is likely','Tell family where you will be and when you will check in']],
['severe','SEVERE','risk 80 and up','#ff4a3d',['Carry out the stay-or-evacuate decision. Do not wait for the power to fail.','Leaving: go early on the Derby to Marshall route with the check-in plan','Staying: shut off nonessentials, keep one room warm, conserve phone battery']],
['winter','WINTER STORM OUTAGE','cold and ice','#4aa3ff',['Layers and blankets for all 11; heat and sleep in one room','Safe heat only: no grills or camp stoves indoors','Know your water shutoff to protect pipes from freezing']],
['cyber','INTERNET, CELL OR GRID FAILURE','cyber event','#b48cff',['Radio for news; phone numbers written down; cash on hand','Stores and gas pumps may be down: keep fuel and food ahead','Go to the agreed meeting point if phones fail']],
['comms','COMMUNICATIONS','radios and power','#4ad0ff',['NOAA weather radio with alerts, plus an AM/FM or shortwave radio, on batteries or hand crank','Family two-way radios, one per vehicle and adult, with spare batteries. FRS needs no license; GMRS is stronger but needs an FCC license','Agreed radio channel, check-in times and a written plan; practice before you need it','Optional: amateur (ham) radio handheld and a Technician license, and CB radios in vehicles for road news','Car chargers, solar panel or power bank, and spare cables for every device','Text instead of calling when networks are busy; paper copy of all phone numbers']],
['secure','SECURITY AND SAFETY','home protection','#ff8aa0',['Firearms (if you own them): locked storage with a plan so children cannot reach them, and ammunition kept cool and dry','Ammo: there is no official standard. A common rule of thumb is a few hundred rounds per firearm you rely on, mixing defensive and practice rounds. Buy what fits your budget and practice with it','Everyone old enough is trained in safe handling; know Kansas and local firearm laws','Cleaning kit, spare magazines, and a flashlight kept with them','Door and window locks checked, outdoor lights ready, and a neighbor watch agreement','Fire extinguishers (kitchen and each floor) and a trauma-ready first aid kit']],
['sanit','SANITATION, COOKING AND PETS','often forgotten','#7fd6a0',['Garbage bags, toilet paper, soap, wipes and feminine and baby supplies','Cooking fuel and a safe way to cook outdoors; manual can opener','Pet food, water and medicine for every animal; leashes or carriers']]];
const RK='oisac_ready_v1';
let rMem={};const rStore=()=>{try{return window['local'+'Storage']}catch(e){return null}};
const rGet=()=>{try{const s=rStore();return s?JSON.parse(s.getItem(RK)||'{}'):rMem}catch(e){return rMem}};
const rSet=o=>{rMem=o;try{const s=rStore();if(s)s.setItem(RK,JSON.stringify(o))}catch(e){}};
function rDraw(band){
  const st=rGet();let tot=0,done=0;
  $('r-lists').innerHTML=RD.map(([id,t,sub,col,items])=>{
    const here=band&&id===band.toLowerCase();
    return `<div class="gc" style="border-left:3px solid ${col};margin:8px 0"><b style="color:${col}">${t}</b> <small>${sub}</small>${here?' <i class="tag" style="background:'+col+';color:#001">YOU ARE HERE</i>':''}`+items.map((x,i)=>{const k=id+i;tot++;if(st[k])done++;return `<label style="display:flex;gap:8px;align-items:flex-start;padding:3px 0;cursor:pointer;${st[k]?'opacity:.55;text-decoration:line-through':''}"><input type="checkbox" data-k="${k}" ${st[k]?'checked':''} style="margin-top:3px;width:16px;height:16px;flex:none"><span>${esc(x)}</span></label>`}).join('')+'</div>'}).join('');
  $('r-prog').innerHTML=`<div style="display:flex;justify-content:space-between"><span>Checked off</span><span>${done} of ${tot}</span></div><div style="height:8px;background:#0b2a33;margin:4px 0 8px"><div style="height:8px;width:${tot?100*done/tot:0}%;background:#2bff88"></div></div>`;
  document.querySelectorAll('#r-lists input').forEach(i=>i.onchange=()=>{const s=rGet();if(i.checked)s[i.dataset.k]=1;else delete s[i.dataset.k];rSet(s);rDraw(band)});
}

const VEH0=[{n:'Kia Soul',seats:2,fuel:'Gasoline',note:'Seats 5 but used for 2 people so the dog cage system fits. Carries the four big dogs: Cookie, Nico, Bella and Lacey.'},{n:'2020 Armada',seats:8,fuel:'Gasoline',note:'Seats 8. Pulls the trailer. Third row: Conan, the cat kennel (Lulu, Mori, Zeta) in the middle, Junior. Middle row: Faith, Charlie in his own small kennel, Phoebe. Excess firearms and ammunition go in the back.'},{n:'Semi-truck',seats:3,fuel:'Diesel',note:'The cab has 2 seats (John, Eva). Elizabeth rides in a child protective seat attached to a carrier bolted to the floorboard, which makes 3 places. The sleeper cabin holds up to 18 totes.'}];
const ROS0=[['John','adult',1,2,1],['Jonas','adult',1,1,0,1],['Faith','adult',1,1,0,2],['Phoebe','adult',1,1,0,4],['Ashton','adult',1,0,0],['Eva','adult',1,2,0],['Conan','child',1,1,0,5],['Junior','child',1,1,0,7],['Elizabeth','toddler',1,2,0],['Rebecca','adult',1,0,1],['William','adult',1,1,1]];
const PET0=[['Cookie',0,'dog',0],['Nico',0,'dog',0],['Bella',0,'dog',0],['Lacey',0,'dog',0],['Charlie (small dog)',1,'dog',1,'',3],['Lulu',1,'cat',1,'',6],['Mori',1,'cat',0],['Zeta',1,'cat',0]];
const RRK='oisac_house_v2';let rH=null;
function hGet(){if(rH)return rH;try{const s=rStore();const v=s&&s.getItem(RRK);rH=v?JSON.parse(v):null}catch(e){rH=null}
  if(!rH||!rH.ros)rH={ros:ROS0.map(x=>x.slice()),veh:VEH0.map(x=>Object.assign({},x)),pets:PET0.map(x=>x.slice())};
  if(rH.vehV!==3){rH.veh=VEH0.map(x=>Object.assign({},x));rH.vehV=3}
  if(rH.petsV!==5){rH.pets=PET0.map(x=>x.slice());rH.petsV=5}
  if(rH.rosV!==5){rH.ros=rH.ros.filter(p=>!/^(Mom|Dad|Jason|Adult \(add name\))$/.test(p[0]));}
  if(rH.rosV!==5){const pf={Jonas:1,Faith:2,Phoebe:4,Conan:5,Junior:7};rH.ros.forEach(p=>{if(pf[p[0]]!==undefined)p[5]=pf[p[0]]});rH.rosV=5}
  if(!rH.load)rH.load={semi:9,trailer:'5x8',carry:'William, John, Ashton',excess:'Back of the Armada',other:'Two BLUETTI Elite 200 V2 power stations and two PV350 solar panels (from your earlier plan, still to be placed), water, tools, food, medicine, documents'};return rH}
function hSave(){try{const s=rStore();if(s)s.setItem(RRK,JSON.stringify(rH))}catch(e){}}
function rosGet(){return hGet().ros}
const SEL='background:#06161a;color:inherit;border:1px solid #1d4a55;padding:3px';
function houseDraw(){
  const H=hGet(),R=H.ros,V=H.veh;
  const vo=(cur)=>`<option value="-1"${cur<0?' selected':''}>No vehicle yet</option>`+V.map((v,j)=>`<option value="${j}"${cur===j?' selected':''}>${esc(v.n)}</option>`).join('');
  $('r-roster').innerHTML='<small>Edit names, change a group, pick a vehicle, mark the driver, untick anyone not in the plan, or add people. Everything recalculates.</small>'+R.map((p,i)=>`<div style="display:flex;gap:6px;align-items:center;margin:3px 0;flex-wrap:wrap"><input type="checkbox" data-i="${i}" data-f="inc" ${p[2]?'checked':''} style="width:16px;height:16px"><input data-i="${i}" data-f="name" value="${esc(p[0])}" style="flex:1;min-width:110px;${SEL}"><select data-i="${i}" data-f="grp" style="${SEL}"><option value="adult"${p[1]==='adult'?' selected':''}>Adult</option><option value="child"${p[1]==='child'?' selected':''}>Child</option><option value="toddler"${p[1]==='toddler'?' selected':''}>Toddler or baby</option></select><select data-i="${i}" data-f="veh" style="${SEL}">${vo(p[3])}</select><label style="display:flex;gap:3px;align-items:center;font-size:12px"><input type="checkbox" data-i="${i}" data-f="drv" ${p[4]?'checked':''} style="width:14px;height:14px">driver</label><button data-i="${i}" data-f="del" class="tag gray" style="cursor:pointer">X</button></div>`).join('')+'<button id="r-add" class="tag gray" style="cursor:pointer;margin:6px 0">ADD PERSON</button>';
  const inc=R.filter(p=>p[2]),n=inc.length,ad=inc.filter(p=>p[1]==='adult').length,ch=inc.filter(p=>p[1]==='child').length,td=inc.filter(p=>p[1]==='toddler').length;
  const cal=ad*2000+ch*2000+td*1000,dogs=H.pets.length;
  const rows=[4,14,30].map(d=>`<tr><td>${d} days</td><td>${(n*d).toLocaleString()} gal</td><td>${(cal*d).toLocaleString()}</td><td>${(td*8*d).toLocaleString()}</td></tr>`).join('');
  $('r-supply').innerHTML=`<h2 style="margin-top:12px">SUPPLY MATH <small>${n} people: ${ad} adults, ${ch} children, ${td} toddler or baby, plus ${H.pets.filter(p=>p[2]!=='cat').length} dogs and ${H.pets.filter(p=>p[2]==='cat').length} cats</small></h2>
  <table style="width:100%;border-collapse:collapse;font-size:13px" class="rt"><tr style="color:var(--dim);text-align:left"><th>Plan length</th><th>Water</th><th>Food calories</th><th>Diapers</th></tr>${rows}</table>
  <small>Water: 1 gallon per person per day, a safe overestimate for children and babies; add water for the pets. Food: about 2,000 calories per adult or older child and about 1,000 per toddler, per day. Diapers: about 8 a day per toddler. Per day: ${n} gal water, ${cal.toLocaleString()} calories. Add dog food and medicine, wipes, and any special diets. Hot weather, illness and nursing raise water needs.</small>`;
  (function(){const H=hGet(),hrs=Math.max(1,Math.min(24,+H.fh||7)),cl=Math.ceil;
    const plan=t=>{const w=t==='toddler'?cl(hrs/3):cl(hrs/2.5);
      if(t==='toddler')return[[cl(hrs/3),'pouches of fruit or veggie puree'],[cl(hrs/3),'toddler snack cups or puffs'],[cl(hrs/4),'string cheese or cheese sticks'],[2,'packs of crackers or cereal bars'],[w,'small water bottles, plus a spill-proof cup'],[1,'sandwich or soft meal bar']];
      if(t==='child')return[[cl(hrs/2.5),'granola or cereal bars'],[cl(hrs/3.5),'fruit pouches or applesauce cups'],[cl(hrs/3.5),'snack packs of crackers with peanut butter or cheese'],[1,'bag of trail mix or dry cereal'],[1,'pack of jerky or meat sticks'],[w,'water bottles (16.9 oz)'],[1,'sandwich for the first meal']];
      return[[cl(hrs/2.5),'protein or granola bars'],[cl(hrs/3.5),'packs of peanut butter crackers'],[1,'bag of trail mix or nuts (3 oz)'],[1,'pack of jerky'],[cl(hrs/4),'fruit cups or applesauce pouches'],[w,'water bottles (16.9 oz)'],[1,'sandwich or wrap for the first meal'],[1,'electrolyte packet']]};
    const inc=R.filter(p=>p[2]);
    const cards=inc.map(p=>`<div class="gc" style="margin:6px 0"><b>${esc(p[0])}</b> <small>${p[1]==='toddler'?'toddler':p[1]==='child'?'child':'adult'} backpack</small>${plan(p[1]).map(x=>`<div class="r"><span>${x[1]}</span><span>${x[0]}</span></div>`).join('')}</div>`).join('');
    const tot={};inc.forEach(p=>plan(p[1]).forEach(x=>{tot[x[1]]=(tot[x[1]]||0)+x[0]}));
    const sum=Object.keys(tot).map(k=>`<div class="r"><span>${k}</span><span>${tot[k]}</span></div>`).join('');
    $('r-food').innerHTML=`<small>One small backpack per person, packed so nobody has to dig in a tote while the vehicle is moving. Items are sized to the ride length below and are meant to be eaten as you drive. No cooking and no refrigeration. The three routes take 7.8 to 8.4 hours of driving before stops, so raise the hours to 9 or 10 for a margin.</small>
    <div class="r" style="margin:6px 0"><span>Ride length covered</span><span><input type="number" min="1" max="24" id="r-fh" value="${hrs}" style="width:60px;${SEL}"> hours</span></div>${cards}
    <div class="gc" style="margin:6px 0;border-left:3px solid #ffae2b"><b>Shopping total for ${inc.length} backpacks</b>${sum}<small>Food allergies and medical diets come first. Swap items freely. Pet food and water for the dogs and cats are packed separately.</small></div>`;
    $('r-fh').onchange=e=>{H.fh=+e.target.value||7;hSave();houseDraw()};})();
  document.querySelectorAll('#r-roster [data-f]').forEach(el=>{const i=+el.dataset.i,f=el.dataset.f;
    if(f==='del')el.onclick=()=>{R.splice(i,1);hSave();houseDraw()};
    else el.onchange=()=>{if(f==='inc')R[i][2]=el.checked?1:0;else if(f==='drv')R[i][4]=el.checked?1:0;else if(f==='veh')R[i][3]=+el.value;else if(f==='name')R[i][0]=el.value;else R[i][1]=el.value;hSave();houseDraw()}});
  $('r-add').onclick=()=>{R.push(['New person','adult',1,-1,0]);hSave();houseDraw()};
}

function loadHtml(H,R){
  const L=H.load;if(L.loadV!==2){L.semi=18;L.semiCap=18;L.levels=2;L.extra=0;L.loadV=2}
  const pers=R.length,extra=Math.max(0,+L.extra||0),tot=pers+extra,cap=Math.max(0,+L.semiCap||0),semi=Math.max(0,Math.min(+L.semi||0,cap,tot)),rest=tot-semi;
  const per=L.trailer==='8x10'?18:L.trailer==='5x8'?9:0,lv=Math.max(1,+L.levels||1),tcap=per*lv,layers=per?Math.ceil(rest/per):0;
  const I=k=>`<input data-ld="${k}" value="${esc(L[k])}" style="width:100%;${SEL}">`;
  const N=(k,v,mx)=>`<input type="number" min="0" max="${mx}" data-ld="${k}" value="${v}" style="width:60px;${SEL}">`;
  const warn=rest>tcap&&per?`<div style="color:#ffae2b;font-size:12px">The trailer needs ${layers} levels for ${rest} totes; the plan has ${lv}.</div>`:'';
  return `<h2 style="margin-top:12px">LOAD PLAN</h2>
  <div class="gc" style="margin:8px 0;border-left:3px solid #ffae2b"><b>27-gallon totes</b> <small>${pers} personal (one per person)${extra?' plus '+extra+' extra':''} = ${tot} totes</small>
  <div class="r"><span>Extra supply totes beyond one per person</span><span>${N('extra',extra,60)} totes</span></div>
  <div class="r"><span>Sleeper cabin capacity (semi)</span><span>${N('semiCap',cap,60)} totes</span></div>
  <div class="r"><span>Placed in the sleeper cabin</span><span>${N('semi',semi,cap)} of ${cap}, ${cap-semi} open</span></div>
  <div class="r"><span>Placed in the trailer</span><span>${rest} totes</span></div>
  <div class="r"><span>Trailer (pulled by the Armada)</span><span><select data-ld="trailer" style="${SEL}"><option value="5x8"${L.trailer==='5x8'?' selected':''}>5 by 8</option><option value="8x10"${L.trailer==='8x10'?' selected':''}>8 by 10</option><option value="undecided"${L.trailer==='undecided'?' selected':''}>Undecided</option></select></span></div>
  <div class="r"><span>Minimum tote levels in the trailer</span><span>${N('levels',lv,6)} levels</span></div>
  <div class="r"><span>Trailer tote capacity</span><span>${per?tcap+' totes ('+per+' per level)':'pick a size'}</span></div>
  ${warn}
  <small>Total tote space: ${cap+tcap} places (${cap} sleeper plus ${tcap} trailer) for ${tot} totes, so ${cap+tcap-tot} places stay open for other essentials. The sleeper alone holds all ${pers} personal totes, so the trailer can carry supply totes, water, tools and the power equipment. Capacity per level assumes a typical 27-gallon tote of about 30 by 20 by 12 inches on a clear floor; measure your totes and the trailer, and leave room for the tongue and tie-downs. Keep heavy totes low and over the axle. Check the Armada's tow rating and the trailer's weight rating against the loaded weight in your owner's manual; I have not verified either.</small></div>
  <div class="gc" style="margin:8px 0;border-left:3px solid #ff8aa0"><b>Firearms and ammunition</b>
  <div style="margin-top:4px"><small>Carried on the person (necessity):</small>${I('carry')}</div>
  <div style="margin-top:4px"><small>Excess firearms and ammunition:</small>${I('excess')}</div>
  <small>Keep excess firearms locked and unloaded, with ammunition stored separately in a secured container, out of reach of the children and animals. Laws on carrying and transporting firearms differ by state, and your route crosses Kansas, then Missouri or Oklahoma, then Arkansas. Check each state's rules before you go. Federal safe-passage rules generally expect firearms unloaded and locked away, not readily accessible, in the vehicle when passing through a state that would not otherwise allow them. I have not verified current law for these states.</small></div>
  <div class="gc" style="margin:8px 0;border-left:3px solid #7fd6a0"><b>Other essentials</b><div style="margin-top:4px">${I('other')}</div></div>`;
}
function seatMap(H,R,V,j){
  const v=V[j],nm=(v.n||'').toLowerCase(),L=H.load||{};
  const type=/kia|soul/.test(nm)?'car':/armada|suv/.test(nm)?'suv':/semi|truck/.test(nm)?'semi':'gen';
  const S=[];const add=(x,y,cs)=>S.push({x,y,w:46,h:46,cs:!!cs});
  let W=200,Ht=300,extra='';
  if(type==='car'){W=170;Ht=270;add(20,50);add(104,50);}
  else if(type==='suv'){W=200;Ht=360;add(20,50);add(134,50);add(20,110);add(77,110);add(134,110);add(20,170);add(77,170);add(134,170);}
  else if(type==='semi'){W=260;Ht=400;add(20,50);add(194,50);add(107,110,1);}
  else{W=200;const n=Math.max(1,v.seats|0);for(let i=0;i<n;i++)add(20+(i%2)*134/1,50+Math.floor(i/2)*60);Ht=110+Math.ceil(n/2)*60;}
  const occ=R.filter(p=>p[3]===j),pets=H.pets.filter(p=>p[1]===j),cats0=pets.filter(p=>p[2]==='cat').map(p=>p[0]);
  const fill=Array(S.length).fill(null),over=[];
  const put=(o,pref)=>{let k=-1;if(pref)k=S.findIndex((s,i)=>!fill[i]&&s.cs);if(k<0)k=S.findIndex((s,i)=>!fill[i]&&!s.cs);if(k<0)k=S.findIndex((s,i)=>!fill[i]);if(k<0){over.push(o.t);return}fill[k]=o};
  const done=new Set();
  occ.filter(p=>!p[4]&&p[5]!=null&&p[5]!==''&&S[p[5]]&&!fill[p[5]]).forEach(p=>{fill[p[5]]={t:p[0],k:p[1]==='child'?'kid':p[1]==='toddler'?'kid':'adl'};done.add(p)});
  pets.filter(p=>+p[3]>0&&p[5]!=null&&p[5]!==''&&S[p[5]]&&!fill[p[5]]).forEach(p=>{fill[p[5]]=p[2]==='cat'?{t:'Kennel',k:'pet',sub:cats0.join(', ')}:{t:p[0].replace(/ \(.*\)/,''),k:'pet',sub:'',kn:1};done.add(p)});
  occ.filter(p=>p[4]).forEach(p=>{if(!fill[0])fill[0]={t:p[0],k:'drv'};else put({t:p[0],k:'drv'})});
  occ.filter(p=>!p[4]&&!done.has(p)&&p[1]==='toddler').forEach(p=>put({t:p[0],k:'kid',cs:1},1));
  occ.filter(p=>!p[4]&&!done.has(p)&&p[1]!=='toddler').forEach(p=>put({t:p[0],k:p[1]==='child'?'kid':'adl'}));
  const cats=pets.filter(p=>p[2]==='cat').map(p=>p[0]),cageDogs=pets.filter(p=>p[2]!=='cat'&&!(+p[3])&&!p[4]);
  pets.filter(p=>+p[3]>0&&!done.has(p)).forEach(p=>{if(p[2]==='cat')put({t:'Kennel',k:'pet',sub:cats.join(', ')});else put({t:p[0].replace(/ \(.*\)/,''),k:'pet'})});
  pets.filter(p=>p[4]).forEach(p=>{const o=fill.find(f=>f&&f.t===p[4]);if(o)o.lap=(o.lap?o.lap+', ':'')+p[0].replace(/ \(.*\)/,'')});
  const C={drv:['#0e5a66','#35e0f0'],adl:['#14452c','#7fd6a0'],kid:['#5a4a10','#ffd75e'],pet:['#5a3410','#ffae2b']};
  const tx=(x,y,s,sz,c,b)=>`<text x="${x}" y="${y}" text-anchor="middle" font-size="${sz}" fill="${c}"${b?' font-weight="700"':''}>${esc(s)}</text>`;
  let g=`<rect x="4" y="4" width="${W-8}" height="${Ht-8}" rx="22" fill="#0b1118" stroke="#35e0f0" stroke-opacity=".5" stroke-width="2"/>`;
  g+=tx(W/2,30,'FRONT',10,'#8aa',1);
  S.forEach((s,i)=>{const o=fill[i],c=o?C[o.k]:['transparent','#556'];
    g+=`<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="8" fill="${c[0]}" stroke="${c[1]}" stroke-width="2"${o?'':' stroke-dasharray="4 3"'}/>`;
    const cx=s.x+s.w/2;
    if(o){const nmx=o.t.length>9?o.t.slice(0,8)+'.':o.t;g+=tx(cx,s.y+20,nmx,11,'#fff',1);g+=tx(cx,s.y+34,o.lap?'+'+o.lap+' (lap)':o.k==='drv'?'DRIVER':o.cs?'CHILD SEAT':o.k==='pet'?(o.sub?'cats':o.kn?'kennel':'pet'):o.k==='kid'?'child':'adult',8.5,c[1]);}
    else g+=tx(cx,s.y+27,'open',10,'#778');
    if(s.cs)g+=tx(cx,s.y+s.h+12,'on carrier bolted to floor',8,'#8aa');
  });
  const sub=fill.find(o=>o&&o.sub);
  let y0=Math.max(...S.map(s=>s.y+s.h))+(type==='semi'?24:18);
  if(type==='car'){g+=`<rect x="20" y="${y0}" width="${W-40}" height="${Ht-y0-24}" rx="8" fill="#5a3410" fill-opacity=".35" stroke="#ffae2b" stroke-dasharray="5 3"/>`+tx(W/2,y0+26,'DOG CAGE (rear)',11,'#ffae2b',1)+cageDogs.map((d,i)=>tx(W/2,y0+46+i*16,d[0],11,'#fff')).join('');}
  if(type==='suv'){g+=`<rect x="20" y="${y0}" width="${W-40}" height="${Ht-y0-26}" rx="8" fill="#222" stroke="#8aa" stroke-dasharray="5 3"/>`+tx(W/2,y0+22,'CARGO',11,'#8aa',1)+tx(W/2,y0+40,'excess firearms + ammo',10,'#fff')+tx(W/2,y0+54,'(locked, ammo separate)',9,'#8aa')+`<rect x="${W/2-4}" y="${Ht-22}" width="8" height="18" fill="#8aa"/>`+tx(W/2,Ht+2,'hitch: trailer',9,'#8aa');}
  if(type==='semi'){const cap=L.loadV!==2?18:Math.max(0,+L.semiCap||18),placed=Math.min(L.loadV!==2?18:(+L.semi||0),cap,R.length+(+L.extra||0));const cols=6,sz=26;g+=`<rect x="14" y="${y0}" width="${W-28}" height="${Ht-y0-16}" rx="8" fill="#1a2430" stroke="#8aa" stroke-dasharray="5 3"/>`+tx(W/2,y0+18,'SLEEPER CABIN: '+placed+' of '+cap+' totes',11,'#8aa',1);for(let t=0;t<cap;t++){const cx=26+(t%cols)*(sz+8),cy=y0+30+Math.floor(t/cols)*(sz+8);g+=`<rect x="${cx}" y="${cy}" width="${sz+4}" height="${sz}" rx="4" fill="${t<placed?'#14452c':'transparent'}" stroke="${t<placed?'#7fd6a0':'#556'}"${t<placed?'':' stroke-dasharray="3 2"'}/>`;}
    Ht=Ht;}
  let note='';if(sub)note+=`<div style="font-size:11px;color:#ffae2b">Kennel holds: ${esc(sub.sub)}</div>`;
  if(over.length)note+=`<div style="font-size:11px;color:#ff6b6b">No seat for: ${esc(over.join(', '))}</div>`;
  return `<div style="text-align:center"><b style="font-size:12px">${esc(v.n)}</b> <small>(${esc(v.fuel||'')})</small><svg viewBox="0 0 ${W} ${Ht+10}" style="width:100%;max-width:${W*1.2}px;display:block;margin:2px auto" font-family="sans-serif">${g}</svg>${note}</div>`;
}
function seatMapAll(H,R,V){return `<h2 style="margin-top:6px">SEATING MAP</h2><small>Top-down view, front of each vehicle at the top. Positions fill from the Household tab: drivers first, the toddler in the child seat, then everyone else in order.</small><div style="display:flex;flex-wrap:wrap;gap:12px;justify-content:space-around;margin:8px 0">${V.map((v,j)=>seatMap(H,R,V,j)).join('')}</div>`}
function vehDraw(){
  const H=hGet(),R=H.ros.filter(p=>p[2]),V=H.veh;
  const un=R.filter(p=>p[3]<0||!V[p[3]]);
  let seatsTot=0,load=0,petSeats=0;
  const cards=V.map((v,j)=>{const occ=R.filter(p=>p[3]===j),drv=occ.filter(p=>p[4]),dg=H.pets.filter(p=>p[1]===j&&p[2]!=='cat'),ct=H.pets.filter(p=>p[1]===j&&p[2]==='cat'),ps=H.pets.filter(p=>p[1]===j).reduce((a,p)=>a+(+p[3]||0),0),used=occ.length+ps;
    seatsTot+=v.seats;load+=occ.length;petSeats+=ps;
    const warn=[];if(used>v.seats)warn.push('Over capacity by '+(used-v.seats));if(!drv.length)warn.push('No driver marked');if(drv.length>1)warn.push('More than one driver marked');
    return `<div class="gc" style="margin:8px 0;border-left:3px solid #35e0f0"><b>${esc(v.n)}</b> <small>${used} of ${v.seats} seats used (${occ.length} people${ps?', '+ps+' for animals':''})${used<v.seats?', '+(v.seats-used)+' open':''}</small>
    <div class="r"><span>Driver</span><span>${drv.length?esc(drv.map(p=>p[0]).join(', ')):'none'}</span></div>
    <div class="r"><span>Passengers</span><span>${esc(occ.filter(p=>!p[4]).map(p=>p[0]+(p[1]==='toddler'?' (child seat)':'')).join(', ')||'none')}</span></div>
    <div class="r"><span>Dogs</span><span>${esc(dg.map(p=>p[0]).join(', ')||'none')}</span></div>
    <div class="r"><span>Cats</span><span>${esc(ct.map(p=>p[0]).join(', ')||'none')}${ct.length?' (kennel)':''}</span></div>
    <div class="r"><span>Fuel</span><span><input data-vf="${j}" value="${esc(v.fuel||'')}" style="width:130px;${SEL}"></span></div>
    <div style="margin-top:4px"><small>Notes:</small><textarea data-vn="${j}" rows="${Math.max(3,Math.ceil((v.note||'').length/80)+1)}" style="width:100%;resize:vertical;line-height:1.35;${SEL}">${esc(v.note)}</textarea></div>
    ${warn.length?'<div style="color:#ffae2b;font-size:12px;margin-top:3px">'+warn.join('. ')+'</div>':''}</div>`}).join('');
  $('r-veh').innerHTML=`<div class="r" style="display:flex;justify-content:space-between"><span>Vehicles in the convoy</span><span>${V.length}</span></div><div style="display:flex;justify-content:space-between"><span>People assigned</span><span>${load} of ${R.length}</span></div><div style="display:flex;justify-content:space-between"><span>Seats available after animals</span><span>${seatsTot-load-petSeats} open</span></div>`+(un.length>Math.max(0,seatsTot-load-petSeats)?`<div style="color:#ff6a3d;margin:6px 0"><b>Not everyone has a seat yet.</b> ${R.length} people need places, and the three vehicles offer ${seatsTot-petSeats} after the animals. That is ${R.length-(seatsTot-petSeats)} short. Options: seat one or two more people in the Kia by changing the dog cage layout, add a fourth vehicle, or reduce seats used by the animals. Mark who rides where on the Household tab and this will update.</div>`:`<div style="color:#2bff88;margin:6px 0">Every person has a seat.</div>`)+
  seatMapAll(H,R,V)+(un.length?`<div style="color:#ffae2b;margin:6px 0">Not yet in a vehicle: ${esc(un.map(p=>p[0]).join(', '))}. Set each person's vehicle on the Household tab.</div>`:'')+cards+
  loadHtml(H,R)+`<h2 style="margin-top:12px">PETS</h2>`+H.pets.map((p,i)=>`<div style="display:flex;gap:6px;margin:3px 0;flex-wrap:wrap"><input data-pn="${i}" value="${esc(p[0])}" style="flex:1;min-width:110px;${SEL}"><select data-pk="${i}" style="${SEL}"><option value="dog"${p[2]!=='cat'?' selected':''}>Dog</option><option value="cat"${p[2]==='cat'?' selected':''}>Cat</option></select><label style="font-size:12px">seats <input type="number" min="0" max="3" step="1" data-ps="${i}" value="${+p[3]||0}" style="width:48px;${SEL}"></label><select data-pv="${i}" style="${SEL}">${V.map((v,j)=>`<option value="${j}"${p[1]===j?' selected':''}>${esc(v.n)}</option>`).join('')}</select><button data-pd="${i}" class="tag gray" style="cursor:pointer">X</button></div>`).join('')+'<button id="r-addpet" class="tag gray" style="cursor:pointer;margin:6px 0">ADD PET</button><br><small>Seats: how many vehicle seats each animal takes. The four big dogs ride in the Kia cage system, which is already counted by limiting the Kia to 2 people. Charlie takes one Armada seat. The three cats share one kennel, counted once on Lulu.</small><br>'+
  `<small>Plan reminders: one two-way radio and one copy of the route per vehicle, check-in times agreed before leaving, fuel topped off in all ${V.length} vehicles (${V.map(v=>v.n+': '+(v.fuel||'fuel?').toLowerCase()).join(', ')}), water, food, litter and a litter box for the cats, water and food for the dogs, and a spare key and phone charger in each. Keep the vehicle order and a lead and last-vehicle driver agreed in advance.</small>`;
  document.querySelectorAll('#r-veh [data-vn]').forEach(el=>el.onchange=()=>{V[+el.dataset.vn].note=el.value;hSave()});
  document.querySelectorAll('#r-veh [data-vf]').forEach(el=>el.onchange=()=>{V[+el.dataset.vf].fuel=el.value;hSave()});
  document.querySelectorAll('#r-veh [data-pn]').forEach(el=>el.onchange=()=>{H.pets[+el.dataset.pn][0]=el.value;hSave();vehDraw()});
  document.querySelectorAll('#r-veh [data-pv]').forEach(el=>el.onchange=()=>{H.pets[+el.dataset.pv][1]=+el.value;hSave();vehDraw()});
  document.querySelectorAll('#r-veh [data-pk]').forEach(el=>el.onchange=()=>{H.pets[+el.dataset.pk][2]=el.value;hSave();vehDraw()});
  document.querySelectorAll('#r-veh [data-ps]').forEach(el=>el.onchange=()=>{H.pets[+el.dataset.ps][3]=+el.value||0;hSave();vehDraw()});
  document.querySelectorAll('#r-veh [data-pd]').forEach(el=>el.onclick=()=>{H.pets.splice(+el.dataset.pd,1);hSave();vehDraw()});
  document.querySelectorAll('#r-veh [data-ld]').forEach(el=>el.onchange=()=>{H.load[el.dataset.ld]=el.type==='number'?(+el.value||0):el.value;hSave();vehDraw()});
  $('r-addpet').onclick=()=>{H.pets.push(['New pet',0,'dog',0]);hSave();vehDraw()};
}
function gpxDl(i){
  const R=window.RTE.routes[i];const g='<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="OISAC" xmlns="http://www.topografix.com/GPX/1/1">\n<wpt lat="37.5455" lon="-97.2689"><name>Start: Derby, KS</name></wpt>\n<wpt lat="35.9945" lon="-92.5527"><name>End: 393 Only Us Ln, Marshall, AR 72650</name></wpt>\n<trk><name>'+R.name.replace(/&/g,'and')+'</name><trkseg>\n'+R.pts.map(p=>`<trkpt lat="${p[1]}" lon="${p[0]}"/>`).join('\n')+'\n</trkseg></trk></gpx>';
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([g],{type:'application/gpx+xml'}));a.download='Derby-to-Marshall-route'+(i+1)+'.gpx';document.body.appendChild(a);a.click();a.remove();
}
function routesDraw(){
  const T=window.RTE;if(!T){$('r-rmap').innerHTML='<small>Route data file (routes.js) is not loaded.</small>';return}
  $('r-rmap').innerHTML=T.svg;
  $('r-rlist').innerHTML=T.routes.map((r,i)=>`<details style="margin:8px 0"><summary style="cursor:pointer;border-left:6px solid ${r.color};padding:4px 8px"><b>${esc(r.name)}</b> <small>${r.miles} miles, about ${r.hours} hours without stops</small></summary><ol style="margin:6px 0 6px 22px">${r.dirs.map(d=>`<li><b>${esc(d[0])}</b> ${d[0]==='Arrive'?'':esc(d[1])+', '+d[2]+' mi'}</li>`).join('')}</ol><button data-g="${i}" class="tag gray" style="cursor:pointer">DOWNLOAD GPX FOR ORGANIC MAPS</button></details>`).join('');
  document.querySelectorAll('#r-rlist [data-g]').forEach(b=>b.onclick=()=>gpxDl(+b.dataset.g));
  $('r-rhow').innerHTML=`<small><b>Offline use:</b> On your phone, download the Organic Maps maps for Kansas, Missouri, Oklahoma and Arkansas while you have signal, then import the GPX files. Keep the attached Offline Pack on your phone and a second device. Routes were planned on ${esc(T.built)} from OpenStreetMap-based routing data and show normal conditions only; closures change daily, so check a current map or radio. Map data &copy; OpenStreetMap contributors. County lines are for orientation only.</small>`;
}
/* route check: weather alerts and county power outages along each Derby to Marshall route */
let RCBUSY=false;
async function routeCheck(){
  const pane=$('r-pane-routes');if(!pane)return;
  let box=$('r-check');
  if(!box){$('r-rmap').insertAdjacentHTML('beforebegin','<div id="r-check"></div>');box=$('r-check');box.innerHTML='<div class="gc"><b>ROUTE CHECK</b><br><small>Checking weather alerts and power outages along all three routes...</small></div>'}
  if(RCBUSY)return;RCBUSY=true;
  let d=null;try{d=await J(API+'/api/routecheck');if(!d.ok)d=null}catch(e){}
  RCBUSY=false;
  if(!d){box.innerHTML='<div class="gc"><b>ROUTE CHECK</b><br><small>Could not check right now. Do not treat the routes as clear. It retries in 5 minutes.</small></div>';return}
  const col=r=>r.status==='INCOMPLETE DATA'?'#9aa5ad':['#2bff88','#ffae2b','#ff4a3d'][r.lvl];
  const tm=t=>t?new Date(t).toLocaleString('en-US',{weekday:'short',hour:'numeric',minute:'2-digit'}):'further notice';
  const open=[...box.querySelectorAll('details')].map(x=>x.open);
  const gaps=(d.weather_ok?'':' Weather alerts did not load.')+(d.power_failed.length?' Outage data did not load for '+d.power_failed.join(', ')+'.':'');
  box.innerHTML=`<div class="gc"><b>ROUTE CHECK: WEATHER AND POWER, RIGHT NOW</b><br><small>Checked ${new Date(d.fetched).toLocaleTimeString()}. Updates every 5 minutes while this page is open.${d.stale?' Showing the last good check because the newest one failed.':''}</small>
  ${gaps?`<div style="color:#ffae2b">${esc(gaps)}</div>`:''}
  ${d.best!=null?`<div style="margin:6px 0">Fewest problems now: <b style="color:${col(d.routes[d.best])}">${esc(d.routes[d.best].name)}</b></div>`:''}
  ${d.routes.map((r,i)=>`<details style="margin:8px 0"${open[i]?' open':''}><summary style="cursor:pointer;border-left:6px solid ${r.color};padding:4px 8px"><b style="color:${col(r)}">${r.status}</b> · ${esc(r.name)} <small>(${r.warnings} warnings, ${r.alerts.length-r.warnings} other alerts, ${fmt(r.out)} customers out nearby)</small></summary>
   <div style="padding:4px 14px"><b>Weather alerts</b>${r.alerts.map(a=>`<div class="r"><span style="color:${a.rank===3?'#ff4a3d':a.rank===2?'#ffae2b':'#35e0f0'}">${esc(a.event)}</span><span>Mile ${a.from} to ${a.to}, until ${tm(a.ends)}<br><small>${esc(a.counties.join(', '))}</small></span></div>`).join('')||`<div><small>${d.weather_ok?'None on this route.':'Unknown.'}</small></div>`}
   <b>Power outages by county</b>${r.outages.map(o=>`<div class="r"><span style="color:${['inherit','#ffae2b','#ff4a3d'][o.lvl]}">Mile ${o.mile}: ${esc(o.name)}</span><span>${fmt(o.out)} out (${o.pct}%)</span></div>`).join('')||`<div><small>${d.power_failed.length?'Unknown for some states.':'None reported.'}</small></div>`}
   <small>${r.counties} counties along this route. Only counties with outages are listed.</small></div></details>`).join('')}
  <small>Share of each state's customers the outage feed can see: ${Object.entries(d.coverage||{}).map(([k,v])=>k+' '+v+'%').join(', ')||'unknown'}.</small><br>
  <small>This does not check road closures, ice, wrecks or traffic. Before leaving, check ${A('https://www.kandrive.gov','Kansas')}, ${A('https://traveler.modot.org/map/','Missouri')}, ${A('https://oktraffic.org','Oklahoma')} and ${A('https://www.idrivearkansas.com','Arkansas')} road maps. Some alerts cover a whole county, so they may not touch the road itself. Flagged: any warning, or 5% or more of a county without power (avoid or delay); a watch or advisory, or 1% or 500 customers out (caution). It does not send phone alerts.</small></div>`;
}
setInterval(()=>{const p=$('r-pane-routes');if(p&&!p.classList.contains('hide')&&!$('v-ready').classList.contains('hide'))routeCheck()},300000);

function readySub(p){
  ['list','house','veh','routes'].forEach(k=>{const el=$('r-pane-'+k);if(el)el.classList.toggle('hide',k!==p)});
  document.querySelectorAll('#r-sub button').forEach(b=>b.className='tag '+(b.dataset.p===p?'green':'gray'));
  if(p==='house')houseDraw();if(p==='veh')vehDraw();if(p==='routes'){routesDraw();routeCheck()}
}
async function readyLoad(){
  document.querySelectorAll('#r-sub button').forEach(b=>b.onclick=()=>readySub(b.dataset.p));
  let band=null;
  try{const d=await J(API+'/api/outlook');band=d.regions.kansas.band}catch(e){}
  const tag=$('r-tag');tag.textContent=band||'NO DATA';tag.className='tag '+(band?(band==='LOW'?'green':band==='GUARDED'?'cyan':'amber'):'gray');
  $('r-now').innerHTML=band?`<div style="display:flex;justify-content:space-between"><span>Kansas area risk band (from Predictive Planning)</span><span style="color:${PB[band]}">${band}</span></div><small>Do your level and every level before it in this list, starting with ANY TIME.</small>`:'<small>Risk band unavailable right now. Work through the lists from the top.</small>';
  rDraw(band);
  $('r-reset').onclick=()=>{if(confirm('Clear every check mark?')){rSet({});rDraw(band)}};
}

const prev=window.onView;
window.onView=t=>{prev&&prev(t);
  if(t==='shtf watch')watchLoad();
  else if(t==='predictive planning')predLoad();else if(t==='family readiness')readyLoad();
  else if(t==='us internet & cell'){connInit();setTimeout(()=>{CM2.invalidateSize();connLoad()},50)}
  else if(t==='fortress')fortLoad()};
setInterval(()=>{if(!$('v-watch').classList.contains('hide'))watchLoad();if(!$('v-conn').classList.contains('hide'))connLoad();if(!$('v-pred').classList.contains('hide'))predLoad()},300000);
})();

/* ---------------- MUSLIM POPULATION: demographic reference tab. Not connected to any threat rating. ---------------- */
const MP={y:'2026',by:'n',st:null,d:null,geo:null};
const MP_PEW=5500000,MP_PEW_URL='https://www.pewresearch.org/religion/2026/09/03/25-years-after-9-11-a-portrait-of-muslim-americans/';
function mpInit(){
  if(MP.d&&MP.geo)return mpDraw();
  const code=Object.fromEntries(US_ST.map(s=>[s[1],s[0]]));
  Promise.all([J('muslim-pop.json'),J('us-states.json')]).then(([d,g])=>{MP.d=d;MP.geo=g.features.filter(f=>code[f.properties.name]).map(f=>({name:f.properties.name,d:usPath(f.geometry,code[f.properties.name])}));mpDraw()})
   .catch(()=>{$('mp-body').innerHTML='<div class="note" style="color:#ffae2b">NO DATA. The population file did not load. Check that muslim-pop.json is in the public folder.</div>'});
}
function mpDraw(){
  const D=MP.d,est=MP.y==='2026',f=est?MP_PEW/D.nation[0]:1;
  const round=v=>{if(v==null)return null;if(!est)return v;const x=v*f,m=Math.pow(10,Math.max(0,Math.floor(Math.log10(x||1))-1));return Math.round(x/m)*m};
  const num=v=>v==null?'not reported':(est?'about ':'')+round(v).toLocaleString('en-US'),pc=v=>v==null?'not reported':(v*f).toFixed(v*f<1?2:1)+'%';
  const short=v=>{const x=round(v);return x>=1e6?(x/1e6).toFixed(1)+'M':x>=1e3?Math.round(x/1e3)+'k':String(x)};
  const val=n=>{const s=D.states[n];return MP.by==='n'?round(s[0]):s[2]*f};
  const cuts=MP.by==='n'?[25000,100000,250000,500000]:[0.25,0.75,1.5,3],cols=['#10262d','#14505a','#1b7f86','#2bb7b0','#7ff3e0'];
  const color=v=>cols[cuts.filter(c=>v>=c).length];
  const lab=c=>MP.by==='n'?(c>=1000?c/1000+'k':c):c+'%';
  const btn=(k,v,t)=>`<button type="button" data-${k}="${v}" class="${MP[k]===v?'on':''}">${t}</button>`;
  const names=Object.keys(D.states).sort((a,b)=>D.states[b][0]-D.states[a][0]);
  const nat=est?'about 5.5 million':D.nation[0].toLocaleString('en-US');
  let county='';
  if(MP.st){const L=D.counties[MP.st]||[],s=D.states[MP.st];
    county=`<h3>${esc(MP.st)}: counties</h3><div class="note">State total ${num(s[0])} · ${pc(s[2])} of residents · ${s[1]} mosques counted in 2020. Counties with no mosque counted are not listed, which does not mean no Muslims live there.</div>
    <div class="htw" style="max-height:420px"><table><tr><th>County</th><th>Muslims</th><th>Share of residents</th><th>Mosques (2020)</th></tr>${L.map(c=>`<tr><td>${esc(c[0])}${c[3]>25?' <small style="color:#ffae2b">(source figure looks wrong)</small>':''}</td><td>${num(c[1])}</td><td>${pc(c[3])}</td><td>${c[2]}</td></tr>`).join('')}</table></div>`}
  $('mp-body').innerHTML=`<div class="tsum"><span><em>${nat}</em>Muslims in the US, ${est?'2026':'2020'}</span><span><em>${D.nation[1].toLocaleString('en-US')}</em>mosques counted, 2020</span></div>
  <div class="stabs">${btn('y','2026','2026 estimate')}${btn('y','2020','2020 count')}</div><div class="stabs">${btn('by','n','Shade by number')}${btn('by','p','Shade by share of residents')}</div>
  <div class="note">${est?`<b>National figure:</b> <a href="${MP_PEW_URL}" target="_blank" rel="noopener" style="color:#5fe6f2;text-decoration:underline">Pew Research Center, September 2026</a>. <b>State and county figures are my estimate</b>, not Pew's: each 2020 figure is raised by the same ${Math.round((f-1)*100)}% so they add up to Pew's total. Pew and the 2020 count use different methods, and growth surely differs from place to place, so read these as rough.`:`<a href="${D.url}" target="_blank" rel="noopener" style="color:#5fe6f2;text-decoration:underline">${esc(D.source)}</a>. People of all ages associated with a mosque.`} The US Census does not ask about religion. No city figures are shown.</div>
  <svg viewBox="0 0 920 500" style="width:100%;height:auto;display:block" role="img" aria-label="United States map of Muslim population">${MP.geo.map(s=>{const v=D.states[s.name];return v?`<path data-s="${esc(s.name)}" d="${s.d}" fill="${color(val(s.name))}" stroke="${s.name===MP.st?'#fff':'#06100c'}" stroke-width="${s.name===MP.st?3:1}" style="cursor:pointer"><title>${esc(s.name)}: ${num(v[0])}, ${pc(v[2])}</title></path>`:''}).join('')}</svg>
  <div class="note">${cols.map((c,i)=>`<span style="display:inline-block;margin-right:12px"><i style="display:inline-block;width:11px;height:11px;background:${c};margin-right:4px"></i>${i===0?'under '+lab(cuts[0]):i===4?lab(cuts[3])+' and up':lab(cuts[i-1])+' to '+lab(cuts[i])}</span>`).join('')}</div>
  <div class="note">Tap a state on the map or in the table to see its counties.</div><div id="mp-county">${county}</div>
  <h3>All states</h3><div class="htw" style="max-height:480px"><table><tr><th>State</th><th>Muslims</th><th>Share of residents</th><th>Mosques (2020)</th></tr>${names.map(n=>{const s=D.states[n];return `<tr data-s="${esc(n)}" style="cursor:pointer"><td>${esc(n)}</td><td>${num(s[0])}</td><td>${pc(s[2])}</td><td>${s[1]}</td></tr>`}).join('')}</table></div>`;
  const svg=$('mp-body').querySelector('svg'),boxes=[...svg.querySelectorAll('path')].map(p=>[p.dataset.s,p.getBBox()]);
  boxes.forEach(([n,b])=>{if(b.width<34||b.height<24)return;const shift={Florida:[22,0],Louisiana:[-9,0],Michigan:[14,18],Maryland:[-14,-7],Idaho:[0,14],California:[-6,0]}[n]||[0,0];
    const t=document.createElementNS('http://www.w3.org/2000/svg','text');t.textContent=short(D.states[n][0]);
    Object.entries({x:b.x+b.width/2+shift[0],y:b.y+b.height/2+4+shift[1],'text-anchor':'middle','font-size':12,'font-weight':700,fill:'#fff',stroke:'#04120a','stroke-width':3,'paint-order':'stroke','pointer-events':'none'}).forEach(([k,v])=>t.setAttribute(k,v));svg.appendChild(t)});
}
document.addEventListener('click',e=>{const v=$('v-muslim');if(!v||!v.contains(e.target)||!MP.d)return;const b=e.target.closest('[data-y],[data-by],[data-s]');if(!b)return;
  if(b.dataset.y)MP.y=b.dataset.y;if(b.dataset.by)MP.by=b.dataset.by;if(b.dataset.s)MP.st=b.dataset.s;mpDraw();
  if(b.dataset.s)$('mp-county').scrollIntoView({behavior:'smooth',block:'nearest'})});
{const prev=window.onView;window.onView=t=>{prev&&prev(t);if(t==='muslim population')mpInit()}}
