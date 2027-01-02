const API=(()=>{const b=window.__API_BASE__||'';return b.startsWith('__PORT_')?'':b})();
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const J=async u=>{const r=await fetch(u);if(!r.ok)throw new Error(r.status);return r.json()};
const LV=['NORMAL','ELEVATED','HIGH','SEVERE'],CL=['t-normal','t-elevated','t-high','t-severe'];
const S={};const ticker=[];
function setBadge(id,lvl){const e=$(id);e.className='badge'+(id==='b-all'?' big':'')+' '+(lvl<0?'t-unk':CL[lvl]);e.querySelector('b').textContent=lvl<0?'NO DATA':LV[lvl]}
function setTag(id,lvl,txt){const e=$(id);if(!e)return;e.className='tag '+(lvl<0?'gray':CL[lvl]);e.textContent=txt||(lvl<0?'NO DATA':LV[lvl])}
const ago=t=>{const m=(Date.now()-new Date(t))/6e4;if(isNaN(m))return'';return m<60?Math.round(m)+'m':m<1440?Math.round(m/60)+'h':Math.round(m/1440)+'d'};
const list=(id,items,fn,empty='Nothing reported')=>{$(id).innerHTML=items.length?items.map(fn).join(''):`<li class="empty">${empty}</li>`};
const link=(u,t)=>u?`<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`:esc(t);
// clocks
function tick(){const n=new Date();$('clk').textContent=n.toLocaleTimeString('en-GB');$('utc').textContent=n.toISOString().slice(11,19)+'Z';
 $('dt').textContent=n.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'}).toUpperCase()+' · '+(Intl.DateTimeFormat().resolvedOptions().timeZone||'')}
setInterval(tick,1000);tick();
// tabs
const TABS=['ALL','NEWS','COMBAT MAPS','BLIND EYE','CONFLICTS','CYBER','US GRID & WATER','US INTERNET & CELL','SHTF WATCH','PREDICTIVE PLANNING','FAMILY READINESS','FORTRESS','TRANSPORT','SPACE','WEATHER','BIBLE','MUSLIM POPULATION','SOURCES'];
const VIEWS={'news':'v-news','combat maps':'v-combat','blind eye':'v-blind','us grid & water':'v-usgrid','us internet & cell':'v-conn','shtf watch':'v-watch','predictive planning':'v-pred','family readiness':'v-ready','fortress':'v-fortress','bible':'v-bible','space':'v-space','sources':'v-sources','muslim population':'v-muslim'};
// Bible tab: built here so only app.js and bible.html need uploading; the text loads on first open
$('v-sources').insertAdjacentHTML('beforebegin','<section class="view hide" id="v-space"></section>');
$('v-sources').insertAdjacentHTML('beforebegin','<section class="view hide" id="v-bible"><h2 class="vh">BIBLE <small>King James Version. <a href="bible.html" target="_blank" rel="noopener" style="color:#8ecbff">Open full screen</a> &middot; <a href="bible.html" download="KJV-Bible-offline.html" style="color:#8ecbff">Download a copy for offline use</a></small></h2><iframe id="bible-f" title="King James Bible" style="width:100%;height:78vh;min-height:420px;border:0;border-radius:6px;background:#faf7ef"></iframe></section>');
$('v-sources').insertAdjacentHTML('beforebegin','<section class="view hide" id="v-muslim"><h2 class="vh">MUSLIM POPULATION <small>Demographic reference by state and county. Not a threat measure and not connected to any rating.</small></h2><article class="p"><div id="mp-body"><div class="note">Loading map...</div></div></article></section>');
$('tabs').innerHTML=TABS.map((t,i)=>`<button class="${i?'':'on'}" data-t="${t.toLowerCase()}">${t}</button>`).join('');
$('tabs').onclick=e=>{const b=e.target.closest('button');if(!b)return;[...$('tabs').children].forEach(x=>x.classList.toggle('on',x===b));
 const t=b.dataset.t;const vw=VIEWS[t];if(t==='bible'&&!$('bible-f').src)$('bible-f').src='bible.html';if(t==='space')setTimeout(spaceOpen,0);document.querySelectorAll('.view').forEach(v=>v.classList.toggle('hide',v.id!==vw));$('grid').classList.toggle('hide',!!vw);if(vw){document.querySelectorAll('.view .p').forEach(p=>p.classList.remove('hide'));window.scrollTo(0,0);window.onView&&window.onView(t);return}
 document.querySelectorAll('.p').forEach(p=>{const c=p.dataset.cat||'';p.classList.toggle('hide',t!=='all'&&!(c.includes(t)||(t==='space'&&c.includes('space'))||c==='all'&&t!=='all'&&false))});
 if(t==='all'||t==='space'||t==='weather'||t==='grid'||t==='cyber'||t==='transport')setTimeout(()=>map&&map.invalidateSize(),50)};
// map
let map,qLayer,aLayer;
map=L.map('map',{worldCopyJump:true,zoomControl:true}).setView([30,-30],2);
map.setMinZoom(2);map.setMaxZoom(14);map.setMaxBounds([[-85,-540],[85,540]]);
const ESRI='https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}';
const ESRL='https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}';
const ATT='Esri, HERE, Garmin, © OpenStreetMap contributors';
L.tileLayer(ESRI,{attribution:ATT,maxNativeZoom:16,maxZoom:14}).addTo(map);
map.createPane('lblpane').style.zIndex=350;map.getPane('lblpane').style.pointerEvents='none';
L.tileLayer(ESRL,{pane:'lblpane',minZoom:6,attribution:ATT,maxNativeZoom:16,maxZoom:14}).addTo(map);
map.createPane('radpane').style.zIndex=300;map.getPane('radpane').style.pointerEvents='none';
const radar=L.tileLayer('https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913/{z}/{x}/{y}.png',{pane:'radpane',opacity:.65,maxNativeZoom:12,maxZoom:14,attribution:'NEXRAD radar © Iowa Environmental Mesonet'});
const radarRefresh=()=>radar.setUrl(radar._url.split('?')[0]+'?t='+Date.now());
setInterval(()=>{if(map.hasLayer(radar))radarRefresh()},300000);
// retry a radar square up to 3 times if the radar server errors
radar.on('tileerror',e=>{const t=e.tile,n=(t._n||0)+1;if(n>3)return;t._n=n;setTimeout(()=>{t.src=t.src.replace(/&r=\d+$/,'')+(t.src.includes('?')?'':'?')+'&r='+n},n*4000)});
/* radar time slider: last 50 minutes of real radar, then the HRRR model forecast up to 18 hours ahead */
(function(){
  const T='https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/';
  const bar=document.createElement('div');bar.className='rtime';
  bar.innerHTML='<button type="button">&#9654; Play</button><input type="range" aria-label="Radar time"><span class="rlab"></span>';
  $('map').after(bar);
  const btn=bar.querySelector('button'),sl=bar.querySelector('input'),lab=bar.querySelector('.rlab');
  let F=[],now=0,cur=0,timer=null,layers={},init=null,built=0;
  const clock=t=>new Date(t).toLocaleString('en-US',{weekday:'short',hour:'numeric',minute:'2-digit'});
  async function build(){
    built=Date.now();
    try{const d=await J('https://mesonet.agron.iastate.edu/data/gis/images/4326/hrrr/refd_0000.json');init=Date.parse(d.model_init_utc)}catch(e){init=null}
    const f=[50,40,30,20,10].map(m=>({id:'p'+m,url:T+'nexrad-n0q-900913-m'+String(m).padStart(2,'0')+'m/{z}/{x}/{y}.png',t:Date.now()-m*6e4,kind:'PAST RADAR'}));
    f.push({id:'now',t:Date.now(),kind:'LIVE RADAR'});
    if(init)for(let h=1;h<=18;h++){const t=init+h*36e5;if(t>Date.now())f.push({id:'f'+h,url:T+'hrrr::REFD-F'+String(h*60).padStart(4,'0')+'-0/{z}/{x}/{y}.png',t,kind:'FORECAST (computer model)'})}
    Object.values(layers).forEach(l=>map.removeLayer(l));layers={};
    F=f;now=5;sl.min=0;sl.max=F.length-1;show(now);
  }
  function frame(i){const f=F[i];if(f.id==='now')return radar;
    if(!layers[f.id]){const l=layers[f.id]=L.tileLayer(f.url+'?t='+built,{pane:'radpane',opacity:0,maxNativeZoom:8,maxZoom:14});l.addTo(map)}
    return layers[f.id]}
  function show(i){
    cur=i;sl.value=i;const on=map.hasLayer(radar),f=F[i],l=frame(i);
    radar.setOpacity(on&&l===radar?.65:0);Object.values(layers).forEach(x=>x.setOpacity(on&&x===l?.65:0));
    if(timer&&F[i+1])frame(i+1); // load the next picture ahead of time
    lab.textContent=f.kind+' · '+(f.id==='now'?'now':clock(f.t))+(init?'':' · forecast not available right now');
    lab.classList.toggle('fc',f.id[0]==='f');
  }
  function stop(){clearInterval(timer);timer=null;btn.innerHTML='&#9654; Play'}
  btn.onclick=()=>{if(timer)return stop();btn.innerHTML='&#10074;&#10074; Pause';timer=setInterval(()=>show((cur+1)%F.length),900)};
  sl.oninput=()=>{stop();if(F.length)show(+sl.value)};
  map.on('layerremove',e=>{if(e.layer===radar){stop();bar.style.display='none';Object.values(layers).forEach(l=>map.removeLayer(l));layers={}}});
  map.on('layeradd',e=>{if(e.layer===radar&&bar.style.display==='none'){bar.style.display='';build()}});
  setInterval(()=>{if(!timer&&cur===now&&map.hasLayer(radar))build()},600000);
  build();
})();
// ---- country names: hover or tap any country; larger ones are also labeled when zoomed out
const FULLNAME={'Dem. Rep. Congo':'DR Congo','Central African Rep.':'Central African Republic','S. Sudan':'South Sudan','Eq. Guinea':'Equatorial Guinea','Dominican Rep.':'Dominican Republic','Bosnia and Herz.':'Bosnia and Herzegovina','W. Sahara':'Western Sahara','N. Cyprus':'Northern Cyprus','Solomon Is.':'Solomon Islands','Marshall Is.':'Marshall Islands','Falkland Is.':'Falkland Islands','Cayman Is.':'Cayman Islands','eSwatini':'Eswatini'};
let BORDERS=null;
const bordersData=()=>BORDERS||(BORDERS=fetch('borders.geojson').then(r=>r.json()).catch(e=>{BORDERS=null;throw e}));
window.countryNames=m=>bordersData().then(g=>{
 m.createPane('cnames').style.zIndex=390;
 const r=L.svg({pane:'cnames'});
 L.geoJSON(g,{pane:'cnames',style:{renderer:r,stroke:true,color:'#7fe8f5',weight:1,opacity:0,fillOpacity:0},
  onEachFeature:(f,l)=>{const n=FULLNAME[f.properties.name]||f.properties.name;l.bindTooltip(esc(n),{sticky:true,direction:'top',className:'cname-tip'});
   l.on('mouseover',()=>l.setStyle({opacity:.9,fillOpacity:.08}));l.on('mouseout',()=>l.setStyle({opacity:0,fillOpacity:0}))}}).addTo(m);
 // largest land piece of each country, used to decide whether its name fits
 const list=g.features.map(f=>{const polys=f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates;let b=null,a=-1;
  polys.forEach(p=>{const xs=p[0].map(c=>c[0]),ys=p[0].map(c=>c[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);if((x1-x0)*(y1-y0)>a){a=(x1-x0)*(y1-y0);b=[x0,y0,x1,y1]}});
  return{n:FULLNAME[f.properties.name]||f.properties.name,b,a}}).sort((p,q)=>q.a-p.a);
 const labels=L.layerGroup().addTo(m);
 const draw=()=>{labels.clearLayers();const z=m.getZoom();if(z>5)return;const used=[];
  list.forEach(c=>{const[x0,y0,x1,y1]=c.b,ll=[(y0+y1)/2,(x0+x1)/2],sw=m.project([y0,x0],z),ne=m.project([y1,x1],z),w=c.n.length*6.2;
   if(w>(ne.x-sw.x)*1.05||sw.y-ne.y<14)return;const p=m.project(ll,z),box=[p.x-w/2,p.y-7,p.x+w/2,p.y+7];
   if(used.some(u=>box[0]<u[2]&&box[2]>u[0]&&box[1]<u[3]&&box[3]>u[1]))return;used.push(box);
   L.marker(ll,{interactive:false,keyboard:false,icon:L.divIcon({className:'cname',html:'<span>'+esc(c.n)+'</span>',iconSize:[0,0]})}).addTo(labels)})};
 m.on('zoomend',draw);draw()}).catch(()=>{});
countryNames(map);
const CENT={};
fetch('borders.geojson').then(r=>r.json()).then(g=>{
 map.createPane('bpane').style.zIndex=250;
 L.geoJSON(g,{pane:'bpane',style:{color:'#2f7f8a',weight:.8,fillOpacity:0},interactive:false}).addTo(map);
 g.features.forEach(f=>{const p=f.properties;if(!p.iso)return;const polys=f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates;let best=null,ba=-1;
  polys.forEach(pl=>{const xs=pl[0].map(c=>c[0]),ys=pl[0].map(c=>c[1]);const w=Math.max(...xs)-Math.min(...xs),h=Math.max(...ys)-Math.min(...ys);if(w*h>ba){ba=w*h;best=[(Math.min(...ys)+Math.max(...ys))/2,(Math.min(...xs)+Math.max(...xs))/2]}});CENT[p.iso]=best});
 if(window.__cyRender)window.__cyRender()}).catch(()=>{});
qLayer=L.layerGroup();aLayer=L.layerGroup();
const wLayer=L.layerGroup(),gLayer=L.layerGroup(),hLayer=L.layerGroup(),yLayer=L.layerGroup(),cL={L:L.layerGroup(),M:L.layerGroup(),S:L.layerGroup()};

// US power transmission lines (HIFLD), loaded for the visible area when zoomed in
const pgLayer=L.layerGroup();let pgReq=0;
const PGU='https://services1.arcgis.com/Hp6G80Pky0om7QvQ/arcgis/rest/services/Electric_Power_Transmission_Lines/FeatureServer/0/query';
function pgLoad(){if(!map.hasLayer(pgLayer))return;const z=map.getZoom();const st=document.getElementById('pgnote');if(z<5){pgLayer.clearLayers();if(st)st.textContent='Zoom into the US (level 5+) to load power lines';return}
 const b=map.getBounds(),id=++pgReq,minV=z<6?345:z<7?230:z<8?115:69;
 const q=new URLSearchParams({where:'VOLTAGE>='+minV,geometry:[b.getWest(),b.getSouth(),b.getEast(),b.getNorth()].join(','),geometryType:'esriGeometryEnvelope',inSR:4326,outSR:4326,spatialRel:'esriSpatialRelIntersects',outFields:'VOLTAGE,OWNER,VOLT_CLASS',maxAllowableOffset:z<7?.02:.005,resultRecordCount:1500,f:'geojson'});
 if(st)st.textContent='Loading power lines…';
 fetch(PGU+'?'+q).then(r=>r.json()).then(g=>{if(id!==pgReq)return;pgLayer.clearLayers();L.geoJSON(g,{style:f=>{const v=f.properties.VOLTAGE;return{color:v>=500?'#ff4d4d':v>=345?'#ffb020':v>=230?'#37e6ff':'#4cff8a',weight:v>=345?2:1.2,opacity:.85}},onEachFeature:(f,l)=>l.bindTooltip((f.properties.OWNER||'Owner n/a')+' · '+f.properties.VOLTAGE+' kV')}).addTo(pgLayer);if(st)st.textContent=(g.features||[]).length+' lines shown (≥'+minV+' kV) · static grid map, not live outages'}).catch(()=>{if(st)st.textContent='Power line feed unavailable'})}
map.on('moveend',pgLoad);pgLayer.on('add',pgLoad);
const LAYERS=[['rad','US live weather radar',radar,1],['cfL','Conflicts: large',cL.L,1],['cfM','Conflicts: medium',cL.M,1],['cfS','Conflicts: small',cL.S,1],['hz','Hormuz',hLayer,1],['cy','Cyber attacks',yLayer,0],['eq','Earthquakes',qLayer,0],['faa','Ground stops',aLayer,1],['wx','US severe weather',wLayer,0],['gd','World disasters',gLayer,0],['pg','US power grid lines',pgLayer,0]];
$('layers').innerHTML=LAYERS.map(l=>`<label class="${l[3]?'on':''}"><input type="checkbox" data-k="${l[0]}" ${l[3]?'checked':''}>${l[1]}</label>`).join('');
LAYERS.forEach(l=>{if(l[3])l[2].addTo(map)});
$('layers').onchange=e=>{const k=e.target.dataset.k,l=LAYERS.find(x=>x[0]===k);e.target.parentNode.classList.toggle('on',e.target.checked);e.target.checked?l[2].addTo(map):map.removeLayer(l[2])};
function layerOn(k){const i=$('layers').querySelector(`[data-k="${k}"]`);if(i&&!i.checked){i.checked=true;i.dispatchEvent(new Event('change',{bubbles:true}))}}

const AP={SEA:[47.45,-122.3],SFO:[37.62,-122.38],LAX:[33.94,-118.41],ORD:[41.98,-87.9],ATL:[33.64,-84.43],DFW:[32.9,-97.04],DEN:[39.86,-104.67],JFK:[40.64,-73.78],EWR:[40.69,-74.17],LGA:[40.78,-73.87],BOS:[42.36,-71.0],PHL:[39.87,-75.24],CLT:[35.21,-80.94],MIA:[25.79,-80.29],LAS:[36.08,-115.15],PHX:[33.43,-112.01],MSP:[44.88,-93.22],DTW:[42.21,-83.35],IAH:[29.98,-95.34],PDX:[45.59,-122.6],SLC:[40.79,-111.98],STL:[38.75,-90.37],MCI:[39.3,-94.71],OKC:[35.39,-97.6],BWI:[39.18,-76.67],DCA:[38.85,-77.04],IAD:[38.95,-77.46],SAN:[32.73,-117.19],MDW:[41.79,-87.75],MEM:[35.04,-89.98],CVG:[39.05,-84.67],CLE:[41.41,-81.85],PIT:[40.49,-80.23],BUF:[42.94,-78.73],ANC:[61.17,-150.0],HNL:[21.32,-157.92],TPA:[27.98,-82.53],MCO:[28.43,-81.31],FLL:[26.07,-80.15],AUS:[30.2,-97.67],SAT:[29.53,-98.47],HOU:[29.65,-95.28],BNA:[36.13,-86.68],RDU:[35.88,-78.79],SJC:[37.36,-121.93],OAK:[37.72,-122.22],SMF:[38.7,-121.59],BOI:[43.56,-116.22],GEG:[47.62,-117.53],ABQ:[35.04,-106.61],TUL:[36.2,-95.89],MSY:[29.99,-90.26],IND:[39.72,-86.29],CMH:[40.0,-82.89],MKE:[42.95,-87.9],ASE:[39.22,-106.87],BDL:[41.94,-72.68],PVD:[41.72,-71.43],ALB:[42.75,-73.8],SYR:[43.11,-76.11],ROC:[43.12,-77.67],SDF:[38.17,-85.74],BHM:[33.56,-86.75],JAX:[30.49,-81.69],RSW:[26.54,-81.76],PBI:[26.68,-80.09],SNA:[33.68,-117.87],ONT:[34.06,-117.6],BUR:[34.2,-118.36]};
// ---- map -> list linking
const fmtT=t=>{const d=new Date(t);return d.toISOString().slice(5,10)+' '+d.toISOString().slice(11,16)+'Z'};
function goTo(id){
 const el=document.getElementById(id);if(!el)return;
 const p=el.closest('.p');if(p&&p.classList.contains('hide'))document.querySelector('#tabs button[data-t="all"]').click();
 document.querySelectorAll('li.flash').forEach(x=>x.classList.remove('flash'));
 el.scrollIntoView({behavior:'smooth',block:'center'});
 const feed=el.closest('.feed');if(feed){feed.scrollTop=el.offsetTop-feed.clientHeight/2+el.clientHeight/2}
 el.classList.add('flash');setTimeout(()=>el.classList.remove('flash'),6000);
}
window.goTo=goTo;
// ---- loaders
async function space(){try{
 const [kp,sc,al]=await Promise.all([J('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json'),J('https://services.swpc.noaa.gov/products/noaa-scales.json'),J('https://services.swpc.noaa.gov/products/alerts.json')]);
 const rows=kp.map(r=>[r.time_tag,r.Kp]);const last=rows[rows.length-1];const k=parseFloat(last[1]);S.kp=k;$('kp').textContent=k.toFixed(2);
 const cur=sc['0'];const g=+cur.G.Scale,s=+cur.S.Scale,r=+cur.R.Scale;S.g=g;S.s=s;S.r=r;
 $('scales').innerHTML=`<span>G${g}</span><span>S${s}</span><span>R${r}</span>`;
 const lvl=Math.max(g,s,r)>=3?3:Math.max(g,s,r)>=2?2:(g||s||r)?1:(k>=5?2:k>=4?1:0);S.spaceLvl=lvl;setTag('h-space',lvl);
 const c=$('kpchart'),x=c.getContext('2d');c.width=c.clientWidth||300;x.clearRect(0,0,c.width,60);const d=rows.slice(-40);const bw=c.width/d.length;
 d.forEach((r,i)=>{const v=parseFloat(r[1]);x.fillStyle=v>=5?'#ff4a3d':v>=4?'#ffae2b':'#2bff88';const h=v/9*52;x.fillRect(i*bw+1,58-h,bw-2,h)});
 const items=al.filter(a=>/WATCH|WARNING|ALERT|SUMMARY/i.test(a.message)).slice(0,8);
 list('swpc',items,a=>{const t=(a.message.match(/(WATCH|WARNING|ALERT|SUMMARY|CANCEL)[^\r\n]*/i)||[a.message.split('\n')[0]])[0].slice(0,90);return`<li><span>${esc(t)}</span><span class="m">${esc(a.issue_datetime.slice(5,16))}</span></li>`});
 items.slice(0,2).forEach(a=>{const t=(a.message.match(/(WATCH|WARNING|ALERT)[^\r\n]*/i)||[''])[0];if(t)ticker.push(['SPACE',t.slice(0,90),false])});
}catch(e){setTag('h-space',-1);$('swpc').innerHTML='<li class="empty">SWPC feed unavailable</li>'}}
let wxGood=0,wxTried=0,wxBusy=null;
// includes updated alerts; message_type=alert alone drops every warning that has been reissued
const WX_URL='https://api.weather.gov/alerts/active?status=actual&message_type=alert,update&severity=Extreme,Severe';
function wx(){return wxBusy||(wxBusy=wxLoad().finally(()=>{wxBusy=null}))}
function wxStamp(t){$('wx-at').textContent=t}
async function wxFetch(){for(let n=1;;n++){try{const r=await fetch(WX_URL,{cache:'no-store',signal:AbortSignal.timeout(20000)});if(!r.ok)throw new Error(r.status);return await r.json()}catch(e){if(n>=3)throw e;await new Promise(ok=>setTimeout(ok,n*3000))}}}
async function wxLoad(){wxTried=Date.now();try{
 const d=await wxFetch();
 const f=d.features;S.wx=f.length;$('wx-n').textContent=f.length;
 const ext=f.filter(x=>x.properties.severity==='Extreme').length;
 const hot=f.filter(x=>/Tornado|Hurricane|Blizzard|Ice Storm|Flood|Fire|Extreme Wind|Storm Surge|Tsunami/i.test(x.properties.event));
 S.wxLvl=ext>8||f.length>600?3:ext>2||f.length>350?2:f.length>150?1:0;setTag('h-wx',S.wxLvl);
 const cnt={};f.forEach(x=>cnt[x.properties.event]=(cnt[x.properties.event]||0)+1);
 const top=Object.entries(cnt).sort((a,b)=>b[1]-a[1]).slice(0,10);
 list('wx',top,([e,n])=>`<li id="wx-${e.replace(/\W/g,'')}"><span class="${/Tornado|Hurricane|Blizzard|Ice|Surge/.test(e)?'hot':''}">${esc(e)}</span><span class="m">×${n}</span></li>`,'No severe alerts');
 wLayer.clearLayers();f.filter(x=>x.geometry).slice(0,400).forEach(x=>{const e=x.properties.event,c=x.properties.severity==='Extreme'?'#ff4a3d':'#ffae2b';L.geoJSON(x.geometry,{style:{color:c,weight:1,fillOpacity:.2}}).bindPopup(`<b>${esc(e)}</b><br>${esc((x.properties.areaDesc||'').slice(0,120))}<br>until ${fmtT(x.properties.expires||x.properties.ends||Date.now())}<br><a href="#" onclick="goTo('wx-${e.replace(/\W/g,'')}');return false" style="color:#2bff88">Show in list ↓</a>`).addTo(wLayer)});
 hot.slice(0,2).forEach(x=>ticker.push(['NWS',x.properties.headline.slice(0,110),x.properties.severity==='Extreme']));
 wxGood=Date.now();wxStamp(' · checked '+new Date().toLocaleTimeString('en-GB'));
}catch(e){
 if(wxGood){wxStamp(' · NOT UPDATING, last good '+new Date(wxGood).toLocaleTimeString('en-GB'));if(Date.now()-wxGood>1800000)setTag('h-wx',-1)}
 else{setTag('h-wx',-1);$('wx').innerHTML='<li class="empty">NWS feed unavailable, retrying</li>'}
}}
// weather refreshes every 2 min, and right away when the tab or computer wakes up
const wxWake=()=>{if(document.hidden||Date.now()-wxTried<60000)return;wx().then(gauges);if(map.hasLayer(radar))radarRefresh()};
setInterval(()=>wx().then(gauges),120000);
document.addEventListener('visibilitychange',wxWake);window.addEventListener('online',wxWake);window.addEventListener('focus',wxWake);

async function eq(){try{
 const d=await J('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson');
 const f=d.features;$('eq-n').textContent=f.length;const sorted=[...f].sort((a,b)=>b.properties.mag-a.properties.mag);
 const mx=sorted[0].properties.mag;S.eqLvl=mx>=7?2:mx>=6?1:0;setTag('h-eq',S.eqLvl,'M'+mx.toFixed(1)+' MAX');
 $('eq-top').textContent='Largest: '+sorted[0].properties.place;
 const show=sorted.filter((x,i)=>x.properties.mag>=4||i<8).slice(0,40);
 list('eq',show,x=>`<li id="eq-${esc(x.id)}"><span>${link(x.properties.url,'M'+x.properties.mag.toFixed(1)+' '+x.properties.place)}<br><small>${fmtT(x.properties.time)} · depth ${Math.round(x.geometry.coordinates[2])} km</small></span><span class="m">${ago(x.properties.time)}</span></li>`);
 qLayer.clearLayers();f.filter(x=>x.properties.mag>=4).forEach(x=>{const m=x.properties.mag,[lo,la]=x.geometry.coordinates;
  L.circleMarker([la,lo],{radius:3+m*1.4,color:m>=6?'#ff4a3d':'#ffae2b',weight:1,fillOpacity:.35}).bindPopup(`<b>M${m.toFixed(1)}</b> ${esc(x.properties.place)}<br>${fmtT(x.properties.time)} · ${ago(x.properties.time)} ago<br><a href="#" onclick="goTo('eq-${esc(x.id)}');return false" style="color:#2bff88">Show in list ↓</a>`).on('click',()=>goTo('eq-'+x.id)).addTo(qLayer)});
 if(mx>=6)ticker.push(['USGS','M'+mx.toFixed(1)+' '+sorted[0].properties.place,mx>=7]);
}catch(e){setTag('h-eq',-1);$('eq').innerHTML='<li class="empty">USGS feed unavailable</li>'}}
async function kev(){try{
 const d=await J(API+'/api/kev');if(!d.ok)throw 0;S.kev=d.last7;$('kev-n').textContent=d.last7;$('kev-s').textContent=`added in 7d · ${d.ransom7} ransomware-linked · ${d.total} total`;
 S.kevLvl=d.last7>=45?3:d.last7>=28?2:d.last7>=14?1:0;setTag('h-kev',S.kevLvl);
 list('kev',d.items,x=>`<li><span>${link('https://nvd.nist.gov/vuln/detail/'+x.cve,x.cve)} · ${esc(x.vendor)} ${esc(x.product)}${x.ransom?' <b class="hot">RW</b>':''}</span><span class="m">${esc(x.added.slice(5))}</span></li>`);
 d.items.slice(0,2).forEach(x=>ticker.push(['KEV',`${x.cve} ${x.vendor} ${x.product} exploited`,x.ransom]));
}catch(e){setTag('h-kev',-1);$('kev').innerHTML='<li class="empty">KEV feed unavailable</li>'}}
async function ics(){try{const d=await J(API+'/api/ics');if(!d.ok)throw 0;const wk=d.items.filter(i=>Date.now()-new Date(i.date)<7*864e5).length;S.ics=wk;
 list('ics',d.items,x=>`<li><span>${link(x.link,x.title.replace(/^ICSA?-/,'ICSA-').slice(0,100))}</span><span class="m">${ago(x.date)}</span></li>`)}catch(e){$('ics').innerHTML='<li class="empty">ICS feed unavailable</li>'}}
async function adv(){try{const d=await J(API+'/api/advisories');if(!d.ok)throw 0;
 list('adv',d.items,x=>`<li><span>${link(x.link,x.title.slice(0,100))}</span><span class="m">${ago(x.date)}</span></li>`)}catch(e){$('adv').innerHTML='<li class="empty">CISA feed unavailable</li>'}}
async function rw(){try{const d=await J(API+'/api/ransom');if(!d.ok)throw 0;S.rw=d.crit24;$('rw-n').textContent=d.crit24;$('rw-s').textContent=`critical-sector claims in 24h · ${d.last24} total`;
 S.rwLvl=d.crit24>=50?3:d.crit24>=30?2:d.crit24>=12?1:0;setTag('h-rw',S.rwLvl);
 list('rw',d.items,x=>`<li><span>${esc(x.victim.slice(0,34))} <small>${esc(x.sector)} · ${esc(x.group)}${x.country?' · '+esc(x.country):''}</small></span><span class="m">${ago(x.ts)}</span></li>`);
}catch(e){setTag('h-rw',-1);$('rw').innerHTML='<li class="empty">Ransomware feed unavailable</li>'}}
async function faa(){try{const d=await J(API+'/api/faa');if(!d.ok)throw 0;S.faa=d;
 $('f-stop').textContent=d.stops.length;$('f-gdp').textContent=d.gdp.length;$('f-del').textContent=d.delays.length;$('f-cls').textContent=d.closures.length;
 S.faaLvl=d.stops.length>=4?3:d.stops.length>=2||d.gdp.length>=5?2:d.stops.length||d.gdp.length?1:0;setTag('h-faa',S.faaLvl);
 const rows=[...d.stops.map(x=>({t:'STOP',...x})),...d.gdp.map(x=>({t:'GDP',...x})),...d.delays.map(x=>({t:'DELAY',...x})),...d.closures.map(x=>({t:'CLOSED',...x}))];
 list('faa',rows,x=>`<li id="faa-${esc(x.t)}-${esc(x.arpt)}"><span><b class="${x.t==='STOP'||x.t==='CLOSED'?'hot':'warn'}">${x.t}</b> ${esc(x.arpt)} · ${esc(x.reason||'')}</span><span class="m">${esc(x.end||x.avg||'')}</span></li>`,'No delay programs');
 aLayer.clearLayers();d.stops.forEach(x=>{const p=AP[x.arpt];if(p)L.rectangle([[p[0]-.6,p[1]-.8],[p[0]+.6,p[1]+.8]],{color:'#35e0f0',weight:1,fillOpacity:.3}).bindPopup(`<b>${x.arpt}</b> ground stop<br>${esc(x.reason)} · until ${esc(x.end||'n/a')}<br><a href="#" onclick="goTo('faa-STOP-${esc(x.arpt)}');return false" style="color:#2bff88">Show in list ↓</a>`).on('click',()=>goTo('faa-STOP-'+x.arpt)).addTo(aLayer)});
 d.stops.slice(0,2).forEach(x=>ticker.push(['FAA',`Ground stop ${x.arpt}: ${x.reason}`,false]));
}catch(e){setTag('h-faa',-1);$('faa').innerHTML='<li class="empty">FAA feed unavailable</li>'}}
async function svc(){try{const d=await J(API+'/api/services');if(!d.ok)throw 0;
 const bad=d.items.filter(i=>i.indicator!=='none'&&i.indicator!=='unknown');S.svcN=bad.length;S.svcLvl=bad.some(i=>i.indicator==='critical'||i.indicator==='major')?2:bad.length?1:0;
 setTag('h-svc',S.svcLvl,bad.length?bad.length+' ISSUE'+(bad.length>1?'S':''):'ALL OK');
 $('svc').innerHTML=d.items.map(i=>{const c=i.indicator==='none'?'t-normal':i.indicator==='unknown'?'t-unk':(i.indicator==='minor'?'t-elevated':i.indicator==='critical'||i.indicator==='major'?'t-severe':'t-high');
  return`<div><span>${esc(i.name)}</span><em class="${c}" style="border:0">${i.indicator==='none'?'OK':i.indicator==='unknown'?'N/A':esc(i.indicator.toUpperCase())}</em>${i.incidents.length?`<p>${esc(i.incidents.join(' · '))}</p>`:''}</div>`}).join('');
 bad.forEach(i=>ticker.push(['SVC',i.name+': '+(i.incidents[0]||i.desc),i.indicator==='major']));
}catch(e){setTag('h-svc',-1);$('svc').innerHTML='<div>Status feeds unavailable</div>'}}
// One header badge per subject; space is kept apart from Earth weather
(()=>{const box=$('b-all').parentElement;['b-cyber','b-grid','b-svc'].forEach(i=>$(i)?.remove());
 box.insertAdjacentHTML('beforeend',[['cyber','CYBER'],['space','SPACE'],['wx','WEATHER'],['air','AIRPORTS'],['grid','GRID'],['net','NET & CELL'],['dis','DISASTERS']].map(([i,n])=>`<div class="badge" id="b-${i}"><small>${n}</small><b>--</b></div>`).join(''));
 document.head.insertAdjacentHTML('beforeend','<style>.badges{flex-wrap:wrap;gap:6px}.badges .badge:not(.big){min-width:88px;padding:4px 8px}.badges .badge:not(.big) b{font-size:13px}</style>');
 const p=$('h-space').closest('article');p.dataset.cat='space';p.querySelector('h2').firstChild.textContent='SPACE STORMS '})();
// gauges
function gauge(v,lvl){const a=Math.PI*(1-v/100),x=60+48*Math.cos(a),y=62-48*Math.sin(a);const col=['#2bff88','#35e0f0','#ffae2b','#ff4a3d'][lvl];
 return`<svg viewBox="0 0 120 74"><path d="M12 62A48 48 0 0 1 108 62" fill="none" stroke="#12414a" stroke-width="9"/><path d="M12 62A48 48 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}" fill="none" stroke="${col}" stroke-width="9"/><text x="60" y="60" text-anchor="middle" fill="${col}" font-family="Share Tech Mono" font-size="20">${Math.round(v)}</text></svg>`}
function gridRows(){
 const d=S.grid;if(d===undefined)return[['Grid demand','loading']];
 const pc=x=>x&&x.ratio!=null?Math.round(x.ratio*100)+'%':'no data',t=d&&d.texas;
 return[['Demand vs forecast, East / West',pc(d&&d.east)+' / '+pc(d&&d.west)],['Texas demand vs capacity',t&&t.demand&&t.capacity?Math.round(t.demand/t.capacity*100)+'%':'no data']];
}
async function gridGauge(){try{const d=await J(API+'/api/grid');S.grid=d.ok?d:null}catch(e){S.grid=null}gauges()}
setTimeout(gridGauge,1500);setInterval(gridGauge,300000);
function gauges(){
 // one gauge per subject; -1 means no data, which is never shown as normal
 const step=v=>v>=75?3:v>=50?2:v>=25?1:0,num=x=>x??'–';
 const cy=Math.min(100,(S.kev??0)*.9+(S.rw??0)*1.2+(S.ics??0));const cyL=S.kev===undefined&&S.rw===undefined?-1:step(cy);
 const sp=Math.min(100,((S.kp??0)/9)*60+Math.max(S.g||0,S.s||0,S.r||0)*14);const spL=S.kp===undefined?-1:step(sp);
 const ph=Math.min(100,(S.wx??0)*.2);const phL=S.wx===undefined?-1:step(ph);
 const airL=S.faaLvl===undefined?-1:S.faaLvl,air=airL<0?0:airL*25+5,F=S.faa;
 // grid uses the same outage steps as the SHTF watch (1.5%, 3%, 6% of customers without power)
 const pw=S.grid&&S.grid.power,out=pw&&pw.tracked?pw.out/pw.tracked*100:null;
 const gr=out==null?0:Math.min(100,out<3?out/1.5*25:out<6?50+(out-3)/3*25:75+(out-6)*5);const grL=out==null?-1:step(gr);
 const C=S.conn,pct=v=>v==null?'no data':Math.round(v*100)+'%';
 const cL=C?Math.max(C.us_lvl,...C.carriers.map(c=>c.lvl),...C.states.map(x=>x.lvl>=2?2:0)):null;
 // score follows the drop from normal (10% drop = Elevated, 25% = High, 50% = Severe), so the needle moves with the readings
 const low=C?Math.min(...[C.us,...C.carriers.map(c=>c.national)].filter(v=>v!=null)):Infinity,drop=isFinite(low)?Math.max(0,(1-low)*100):0;
 const ds=drop<10?drop*2.4:drop<25?25+(drop-10)/15*25:drop<50?50+(drop-25):Math.min(100,75+(drop-50)/2);
 const net=cL==null?0:Math.min(100,Math.max(ds,cL*25,(S.svcLvl??0)*25+(S.svcLvl?5:0))),netL=cL==null?-1:step(net);
 const below=C?C.states.filter(x=>x.net!=null&&x.net<.9).sort((a,b)=>a.net-b.net):[];
 const gd=S.gd,red=gd?gd.filter(x=>x.level==='Red').length:0,org=gd?gd.filter(x=>x.level==='Orange').length:0;
 const dL=!gd&&S.eqLvl===undefined?-1:Math.max(S.eqLvl??0,red?2:org?1:0),dv=dL<0?0:dL*25+10;
 S.cyL=cyL;S.phL=phL;S.spL=spL;S.grL=grL;
 const g=(t,v,l,rows)=>`<div class="gauge">${l<0?gauge(0,0).replace('>0</text>','>--</text>').replaceAll('#2bff88','#8aa0a6'):gauge(v,l)}<b class="${l<0?'t-unk':CL[l]}" style="border:0">${l<0?'NO DATA':LV[l]}</b><small>${t}</small><ul class="gl">${rows.map(r=>`<li><span>${r[0]}</span><span>${r[1]}</span></li>`).join('')}</ul></div>`;
 $('gauges').innerHTML=g('CYBER',cy,cyL,[['New KEV (7d)',num(S.kev)],['Crit ransomware (24h)',num(S.rw)],['ICS advisories (7d)',num(S.ics)]])+
  g('SPACE STORMS',sp,spL,[['Planetary Kp index',S.kp?.toFixed(1)??'–'],['NOAA geomagnetic / solar / radio',`G${S.g??'-'} / S${S.s??'-'} / R${S.r??'-'}`]])+
  g('WEATHER',ph,phL,[['Severe wx alerts, US',num(S.wx)]])+
  g('AIRPORTS (FAA)',air,airL,[['Ground stops',F?F.stops.length:'–'],['Ground delay programs',F?F.gdp.length:'–'],['Arrival / departure delays',F?F.delays.length:'–']])+
  g('POWER GRID',gr,grL,[['US customers without power',out==null?'no data':pw.out.toLocaleString()+' ('+out.toFixed(2)+'%)'],...gridRows()])+
  g('INTERNET & CELL',net,netL,[['US internet vs normal',C?pct(C.us):'no data'],['States below 90% of normal',C?below.length:'no data'],['Lowest states',below.length?below.slice(0,3).map(x=>esc(x.st)+' '+pct(x.net)).join(', '):'–'],...(C?C.carriers.map(c=>[esc(c.name)+' network',pct(c.national)]):[['Cell carrier networks','no data']]),['Online services with issues',S.svcN??'–'],...(C&&C.src==='radar'?[['Source','backup, less reliable']]:[])])+
  g('QUAKES & DISASTERS',dv,dL,[['Largest quake, 24h',$('h-eq').textContent],['World disasters, red / orange',gd?red+' / '+org:'–']])+bankFuelCard();
 $('gauges').style.gridTemplateColumns='repeat(auto-fit,minmax(210px,1fr))';
 [['b-cyber',cyL],['b-space',spL],['b-wx',phL],['b-air',airL],['b-grid',grL],['b-net',netL],['b-dis',dL]].forEach(([id,l])=>setBadge(id,l));
 // overall: world disasters and backup internet readings are left out so they cannot push it up on their own
 const netO=Math.max(S.svcLvl??-1,cL!=null&&C.src!=='radar'?cL:-1);
 const all=[cyL,spL,phL,airL,grL,netO].filter(x=>x>=0).sort((a,b)=>b-a);
 setBadge('b-all',all.length?Math.round(((all[0]||0)+(all[1]??all[0]))/2+0.01):-1);
}
async function connGauge(){
 let d=null;try{d=await J(API+'/api/connectivity');if(!d.ok)d=null}catch(e){}
 if(!d)try{const r=await J(API+'/api/connectivity_radar');if(r.ok)d=r}catch(e){}
 S.conn=d;gauges()}
setTimeout(connGauge,2000);setInterval(connGauge,600000);

// ---- conflicts
const TN={L:'LARGE',M:'MEDIUM',S:'SMALL'};let cfTier={L:1,M:1,S:1};
const stCol={Worsening:'#ff4a3d',Unchanging:'#ffae2b',Improving:'#2bff88',Developing:'#35e0f0'};
function conflicts(){
 $('cf-asof').textContent='Curated statuses (CFR trend labels plus dated reports) as of '+AS_OF+'. Not a live feed.';
 const w=CONFLICTS.filter(c=>c.s==='Worsening').length;setTag('h-cf',w>=8?3:w>=5?2:1,CONFLICTS.length+' TRACKED');
 $('cf-f').innerHTML=['L','M','S'].map(t=>`<button data-t="${t}" class="on">${TN[t]}</button>`).join('');
 $('cf-f').onclick=e=>{const b=e.target.closest('button');if(!b)return;b.classList.toggle('on');cfTier[b.dataset.t]=b.classList.contains('on')?1:0;rl()};
 function rl(){$('cf').innerHTML=CONFLICTS.filter(c=>cfTier[c.t]).map(c=>`<li class="col1" id="cf-${c.id}" data-id="${c.id}"><div class="row1"><span class="nm">${esc(c.n)}</span><span class="st ${c.s}">${c.s.toUpperCase()}</span></div><div class="tier">${TN[c.t]} · since ${esc(c.since)}</div><div class="cfx">${esc(c.x)}<br>${c.src.map(s=>link(s[1],s[0])).join(' · ')}</div></li>`).join('')||'<li class="empty">No tier selected</li>'}
 rl();window.cfList=rl;
 $('cf').onclick=e=>{if(e.target.closest('a'))return;const li=e.target.closest('li[data-id]');if(!li)return;li.classList.toggle('open');const c=CONFLICTS.find(x=>x.id===li.dataset.id);layerOn('cf'+c.t);map.flyTo(c.ll,c.id==='iran'?6:5,{duration:.8});mk[c.id]&&setTimeout(()=>mk[c.id].openPopup(),900)};
 const mk=window.cfMk={};
 CONFLICTS.forEach(c=>{const col=stCol[c.s]||'#ffae2b',r={L:9,M:7,S:5}[c.t];
  mk[c.id]=L.circleMarker(c.ll,{radius:r,color:col,weight:2,fillColor:col,fillOpacity:.35}).bindPopup(`<b>${esc(c.n)}</b><br>${TN[c.t]} · <b style="color:${col}">${c.s.toUpperCase()}</b> · since ${esc(c.since)}<br>${esc(c.x.slice(0,200))}<br><a href="#" onclick="goTo('cf-${c.id}');document.getElementById('cf-${c.id}').classList.add('open');return false" style="color:#2bff88">Show in list ↓</a>`).on('click',()=>{goTo('cf-'+c.id);document.getElementById('cf-'+c.id)?.classList.add('open')}).addTo(cL[c.t])});
 // Hormuz
 $('hz-d').textContent=HORMUZ.day;$('hz-a').textContent=HORMUZ.asof;
 $('hz').innerHTML=HORMUZ.rows.map(r=>`<li><span><b>${esc(r[0])}</b><br><small>${link(r[2],r[1])}</small></span></li>`).join('');
 L.circle(HORMUZ.ll,{radius:90000,color:'#ff4a3d',weight:2,dashArray:'6 4',fillOpacity:.12}).bindPopup(`<b>Strait of Hormuz</b><br>${HORMUZ.status} · day ${HORMUZ.day}<br>Traffic about 10% of normal; record tanker attacks Dec 17–18.<br><a href="#" onclick="goTo('hz');return false" style="color:#2bff88">Show status ↓</a>`).on('click',()=>goTo('hz')).addTo(hLayer);
}
// ---- bank / fuel warnings (server: /api/bankfuel). Not part of the overall threat level.
function bankFuelCard(){
 const d=S.bf,col={'NO SIGNAL':'#2bff88',UNCONFIRMED:'#ffae2b',WARNING:'#ff4a3d','NO DATA':'#8aa0a6'};
 const row=(k,name)=>{const x=d&&d[k]||{level:'NO DATA',items:[]},c=col[x.level];
  return `<div style="margin-top:8px;text-align:left"><b style="color:${c};border:0;display:inline">${x.level}</b> <small style="display:inline">${name}</small>`+
  (x.items.length?x.items.slice(0,2).map(i=>`<small>${i.region?'YOUR REGION: ':''}${link(i.url,i.title)} (${i.gov?'government source':i.n+' outlet'+(i.n>1?'s':'')})</small>`).join(''):
  `<small>${x.level==='NO DATA'?'Could not check. Do not read this as all clear.':'No bank or fuel warning found in U.S. headlines from the last 3 days.'}</small>`)+'</div>'};
 return `<div class="gauge"><small>BANK / FUEL SYSTEMS</small>${row('fuel','Fuel supply')}${row('bank','Banking and payments')}</div>`}
async function bankFuel(){try{S.bf=await J(API+'/api/bankfuel')}catch(e){S.bf=null}gauges()}
setTimeout(bankFuel,2500);setInterval(bankFuel,900000);
// ---- fuel and banking risk rating, shown under Predictive Planning (server: /api/fuelbank_risk)
async function fuelBank(){
 let d=null;try{d=await J(API+'/api/fuelbank_risk');if(!d.ok)d=null}catch(e){}
 const col={LOW:'#2bff88',NORMAL:'#2bff88',ELEVATED:'#ffae2b',WATCH:'#ffae2b',HIGH:'#ff4a3d','NO DATA':'#8aa0a6'};
 const tip={fuel:'Consider topping off vehicles and checking stored fuel.',bank:'Consider keeping some cash on hand.'};
 const card=(k,name)=>{const x=d?d[k]:{level:'NO DATA',why:[],missing:['the server did not answer']},c=col[x.level];
  return `<div class="gc"><b>${name}</b><div class="r"><span>Rating</span><span style="color:${c}">${x.level}</span></div>`+
  x.why.map(w=>`<small style="display:block${w[0]?';color:#ffae2b':''}">${w[0]?'+'+w[0]+' ':''}${esc(w[1])}</small>`).join('')+
  (x.missing.length?`<small style="display:block;color:#8aa0a6">Not checked: ${esc(x.missing.join(', '))}</small>`:'')+
  (x.level!=='LOW'&&x.level!=='NORMAL'&&x.level!=='NO DATA'?`<small style="display:block;color:${c}">${tip[k]}</small>`:'')+'</div>'};
 $('fb-cards').innerHTML=card('fuel','Fuel supply (Midwest)')+card('bank','Banking and payments');
 const rank={HIGH:3,ELEVATED:2,WATCH:2},top=d?[d.fuel.level,d.bank.level].sort((a,b)=>(rank[b]||0)-(rank[a]||0)):[];
 const t=$('fb-tag'),lv=!d?'NO DATA':rank[top[0]]?top[0]:top.includes('NO DATA')?'NO DATA':'LOW';
 t.className='tag';t.style.color=col[lv];t.textContent=lv;
}
setTimeout(fuelBank,8000);setInterval(fuelBank,900000);
// ---- conflicts found automatically in the news (server: /api/conflicts_auto)
async function autoConflicts(){
 let d;try{d=await J(API+'/api/conflicts_auto');if(!d.ok)throw 0}catch(e){setTimeout(autoConflicts,90000);return}
 for(let i=CONFLICTS.length-1;i>=0;i--)if(CONFLICTS[i].auto){const m=window.cfMk[CONFLICTS[i].id];m&&cL.M.removeLayer(m);delete window.cfMk[CONFLICTS[i].id];CONFLICTS.splice(i,1)}
 const day=t=>new Date(t*1000).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
 const add=d.items.map(a=>({auto:true,id:'auto-'+a.iso,n:(a.us?'US involved: ':'')+a.name+' (auto-detected)',t:'M',s:'Developing',since:day(a.since),ll:a.ll,
  x:'Added automatically, not reviewed. '+(a.gov?'Includes a government source. ':a.n+' outlets. ')+'Latest headline: '+a.title,src:a.src.map(s=>[s.name,s.url])}));
 CONFLICTS.unshift(...add);
 add.forEach(c=>{const col=stCol.Developing;window.cfMk[c.id]=L.circleMarker(c.ll,{radius:8,color:col,weight:3,fillColor:col,fillOpacity:.45}).bindPopup(`<b>${esc(c.n)}</b><br>since ${esc(c.since)}<br>${esc(c.x.slice(0,220))}<br><a href="#" onclick="goTo('cf-${c.id}');return false" style="color:#2bff88">Show in list ↓</a>`).addTo(cL.M)});
 window.cfList&&window.cfList();
 const w=CONFLICTS.filter(c=>c.s==='Worsening').length;setTag('h-cf',w>=8?3:w>=5?2:1,CONFLICTS.length+' TRACKED');
 $('cf-asof').textContent='Curated statuses as of '+AS_OF+'. New conflicts checked automatically at '+new Date(d.checked*1000).toLocaleTimeString('en-US')+'.';
}
// ---- cyber attacks
let CA=[],caDays=90;const EW=new Set('the of and to in a is for on at by with as has have was were from after over new its that this attack attacks cyber cyberattack data breach hit hackers hacked ransomware systems system says report reports bank city county university hospital company services network outage security incident incidents confirms confirmed'.split(' '));
const isEn=t=>{if(!t)return false;const w=t.toLowerCase().match(/[a-z']+/g)||[];if(w.length<3)return /^[\x00-\x7F]*$/.test(t);let h=0;w.forEach(x=>{if(EW.has(x))h++});return h/w.length>=.18&&(t.match(/[^\x00-\x7F]/g)||[]).length/t.length<.05};
const asc=t=>isEn(t)?t:'';
const trUrl=u=>{try{const x=new URL(u);const h=x.hostname.replace(/-/g,'--').replace(/\./g,'-')+'.translate.goog';x.hostname=h;x.searchParams.set('_x_tr_sl','auto');x.searchParams.set('_x_tr_tl','en');x.searchParams.set('_x_tr_hl','en');return x.toString()}catch(e){return u}};
const enNews=x=>'https://news.google.com/search?q='+encodeURIComponent('"'+(x.victim||'')+'" cyber attack')+'&hl=en-US&gl=US&ceid=US:en';
const caEn=x=>isEn((x.title||'')+' '+(x.summary||''));
function caRender(){
 const cut=Date.now()-caDays*864e5,items=CA.filter(x=>new Date(x.date)>=cut);
 $('ca').innerHTML=items.length?items.map((x,i)=>`<li id="cy-${i}"><span>${link(caEn(x)?x.url:trUrl(x.url),x.victim||'Unnamed')} <small>${esc(x.country||'')}${x.gang?' · '+esc(x.gang):''}${caEn(x)?'':' · translated to English'}</small><br><small>${esc(asc(x.title&&x.title!==x.victim?x.title:x.summary||'').slice(0,110))} <a href="${esc(enNews(x))}" target="_blank" rel="noopener">English news</a></small></span><span class="m">${esc((x.date||'').slice(5))}</span></li>`).join(''):'<li class="empty">No incidents in window</li>';
 const o=CA.length?CA[CA.length-1].date:'';$('ca-n').textContent=`${items.length} incidents in last ${caDays} days (feed reaches back to ${o}). Source: ransomware.live reported cyber attacks.`;
 yLayer.clearLayers();const by={};items.forEach((x,i)=>{(by[x.country]=by[x.country]||[]).push([x,i])});
 Object.entries(by).forEach(([c,a])=>{const p=CENT[c];if(!p)return;
  L.circleMarker(p,{radius:4+Math.min(14,a.length*2),color:'#e6e64a',weight:1.5,fillColor:'#e6e64a',fillOpacity:.3}).bindPopup(`<b>${a.length} incident${a.length>1?'s':''} · ${esc(c)}</b><br>${a.slice(0,4).map(([x,i])=>`${esc(x.date.slice(5))} ${esc(x.victim||x.title)}`).join('<br>')}<br><a href="#" onclick="goTo('cy-${a[0][1]}');return false" style="color:#2bff88">Show in list ↓</a>`).on('click',()=>goTo('cy-'+a[0][1])).addTo(yLayer)})}
window.__cyRender=()=>CA.length&&caRender();
$('ca-f').innerHTML=[60,90].map(d=>`<button data-d="${d}" class="${d===90?'on':''}">${d} DAYS</button>`).join('');
$('ca-f').onclick=e=>{const b=e.target.closest('button');if(!b)return;caDays=+b.dataset.d;[...$('ca-f').children].forEach(x=>x.classList.toggle('on',x===b));caRender()};
async function cyber(){try{const d=await J(API+'/api/cyberattacks?days=90');if(!d.ok)throw 0;CA=d.items;setTag('h-ca',CA.length>40?2:1,CA.length+' / 90D');caRender();
 CA.slice(0,2).forEach(x=>ticker.push(['CYBER',(x.victim||x.title||'')+' ('+(x.country||'?')+')',false]))}catch(e){setTag('h-ca',-1);$('ca').innerHTML='<li class="empty">Feed unavailable (rate limited or offline); retry in a few minutes</li>';setTimeout(cyber,90000)}}
// ---- GDACS
const GT={TC:'Cyclone',FL:'Flood',VO:'Volcano',WF:'Wildfire'};
async function gdacs(){try{const d=await J(API+'/api/gdacs');if(!d.ok)throw 0;const it=d.items;S.gd=it;gauges();setTag('h-gd',it.some(x=>x.level==='Red')?3:it.some(x=>x.level==='Orange')?2:0,it.length+' ACTIVE');
 list('gd',it,x=>`<li id="gd-${x.id}"><span>${link(x.url,(GT[x.type]||x.type)+': '+(x.name||'').replace(/^.* in /,''))}<br><small>${esc(x.level)} alert · since ${esc((x.from||'').slice(0,10))}</small></span><span class="m">${esc((x.to||'').slice(5,10))}</span></li>`,'No active events');
 gLayer.clearLayers();it.forEach(x=>{const c=x.level==='Red'?'#ff4a3d':x.level==='Orange'?'#ffae2b':'#4aa8ff';L.circleMarker([x.lat,x.lon],{radius:6,color:c,weight:2,fillColor:c,fillOpacity:.4}).bindPopup(`<b>${esc(GT[x.type]||x.type)}</b> ${esc(x.country||'')}<br>${esc(x.level)} alert · ${esc((x.from||'').slice(0,10))} to ${esc((x.to||'').slice(0,10))}<br><a href="#" onclick="goTo('gd-${x.id}');return false" style="color:#2bff88">Show in list ↓</a>`).on('click',()=>goTo('gd-'+x.id)).addTo(gLayer)})
}catch(e){setTag('h-gd',-1);$('gd').innerHTML='<li class="empty">GDACS unavailable</li>'}}
conflicts();
setTimeout(autoConflicts,3000);setInterval(autoConflicts,600000);
function renderTicker(){const seen=new Set();const t=ticker.filter(x=>{const k=x[0]+x[1];if(seen.has(k))return false;seen.add(k);return true}).slice(-24);$('tk-in').innerHTML=t.length?t.map(x=>`<span>${x[2]?'<b>':''}${esc(x[0])}: ${esc(x[1])}${x[2]?'</b>':''}</span>`).join(''):'<span>Awaiting data feeds…</span>'}
async function all(){ticker.length=0;ticker.push(['HORMUZ','Restricted, day '+HORMUZ.day+'; traffic about 10% of normal, record tanker attacks Dec 17–18',true]);
 await Promise.allSettled([space(),wx(),eq(),kev(),ics(),adv(),rw(),faa(),svc()]);cyber();gdacs();
 gauges();renderTicker();$('upd').textContent='updated '+new Date().toLocaleTimeString('en-GB')}
all();setInterval(all,300000);

;(function(){const b=document.getElementById('tk-btn');if(b)b.onclick=()=>{const t=document.querySelector('.ticker');t.classList.toggle('open');b.textContent=t.classList.contains('open')?'COLLAPSE':'EXPAND'}})();

// ===== SPACE tab: globe with NOAA aurora forecast, live readings and plain explanations =====
const SWPC='https://services.swpc.noaa.gov/';
const SP={lat:48,lon:-97,spin:false,aur:[],land:null,built:false,busy:false};
const RAD=Math.PI/180,vec=(la,lo)=>[Math.cos(la*RAD)*Math.cos(lo*RAD),Math.cos(la*RAD)*Math.sin(lo*RAD),Math.sin(la*RAD)],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
function sunVec(){const d=new Date(),n=(d-Date.UTC(d.getUTCFullYear(),0,0))/864e5;return vec(-23.44*Math.cos(2*Math.PI*(n+10)/365),(12-(d.getUTCHours()+d.getUTCMinutes()/60))*15)}
function globeDraw(){
 const c=$('sp-globe');if(!c)return;const g=c.getContext('2d'),S0=c.width,R=S0/2-6,m=S0/2;
 const f=vec(SP.lat,SP.lon),r=[-Math.sin(SP.lon*RAD),Math.cos(SP.lon*RAD),0],u=[-Math.sin(SP.lat*RAD)*Math.cos(SP.lon*RAD),-Math.sin(SP.lat*RAD)*Math.sin(SP.lon*RAD),Math.cos(SP.lat*RAD)];
 const P=(la,lo)=>{const v=vec(la,lo);return dot(v,f)>0?[m+R*dot(v,r),m-R*dot(v,u)]:null};
 g.clearRect(0,0,S0,S0);g.beginPath();g.arc(m,m,R,0,7);g.fillStyle='#0a2a3a';g.fill();
 const line=(pts,close)=>{let on=false;pts.forEach(([la,lo])=>{const p=P(la,lo);if(!p){on=false;return}on?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]);on=true})};
 g.lineWidth=1;g.strokeStyle='#14465a';g.beginPath();
 for(let la=-60;la<=80;la+=20)line(Array.from({length:181},(_,i)=>[la,i*2-180]));
 for(let lo=-180;lo<180;lo+=30)line(Array.from({length:86},(_,i)=>[i*2-85,lo]));g.stroke();
 if(SP.land){g.strokeStyle='#4fa3b5';g.beginPath();SP.land.forEach(ring=>line(ring.map(p=>[p[1],p[0]])));g.stroke()}
 const sun=sunVec(),st=5;g.fillStyle='rgba(0,0,10,.45)';
 for(let y=m-R;y<m+R;y+=st)for(let x=m-R;x<m+R;x+=st){const a=(x+st/2-m)/R,b=(m-y-st/2)/R,k=1-a*a-b*b;if(k<0)continue;const z=Math.sqrt(k);
  if(a*dot(r,sun)+b*dot(u,sun)+z*dot(f,sun)<0)g.fillRect(x,y,st,st)}
 SP.aur.forEach(([lo,la,v])=>{const p=P(la,lo);if(!p)return;g.fillStyle=v>=50?'rgba(255,74,61,.8)':v>=25?'rgba(255,174,43,.65)':'rgba(43,255,136,'+Math.min(.6,.12+v/50)+')';g.fillRect(p[0]-2.5,p[1]-2.5,5,5)});
 const d=P(37.5455,-97.2689);if(d){g.fillStyle='#fff';g.beginPath();g.arc(d[0],d[1],5,0,7);g.fill();g.font='bold 14px sans-serif';g.fillText('Derby',d[0]+9,d[1]+5)}
 g.strokeStyle='#35e0f0';g.lineWidth=2;g.beginPath();g.arc(m,m,R,0,7);g.stroke();
}
function spaceBuild(){
 if(SP.built)return;SP.built=true;
 const card='<div class="gc" style="margin:0 0 10px">';
 const rows=(a)=>a.map(([k,t])=>`<tr><td style="white-space:nowrap;vertical-align:top;padding:4px 12px 4px 0"><b>${k}</b></td><td style="padding:4px 0">${t}</td></tr>`).join('');
 $('v-space').innerHTML=`<h2 class="vh">SPACE <small>Solar and geomagnetic storms coming from outside Earth. What the sun is doing, and what it can do to power, radio and GPS. Data: NOAA.</small></h2>
 <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start">
  <div style="flex:1 1 380px;max-width:620px">${card}<b>AURORA GLOBE</b><br><canvas id="sp-globe" width="560" height="560" style="width:100%;max-width:560px;display:block;margin:6px auto;cursor:grab;touch-action:none"></canvas>
   <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:center"><button class="tag cyan" style="background:transparent;cursor:pointer;padding:5px 10px" id="sp-us">Over the US</button><button class="tag cyan" style="background:transparent;cursor:pointer;padding:5px 10px" id="sp-pole">Over the North Pole</button><button class="tag cyan" style="background:transparent;cursor:pointer;padding:5px 10px" id="sp-spin">Spin</button></div>
   <small id="sp-when">Loading the aurora forecast...</small><br><small>Drag the globe to turn it. Colored patches show where NOAA's short-range model (about the next hour) expects aurora: green is a lower chance, amber higher, red highest. The dark half is night. The white dot is Derby.</small></div></div>
  <div style="flex:1 1 380px">${card}<b>RIGHT NOW</b><div id="sp-now"><small>Loading...</small></div></div>${card}<b>NEXT THREE DAYS (NOAA forecast)</b><div id="sp-fc"><small>Loading...</small></div></div></div></div>
 ${card}<b>PLANETARY Kp INDEX, PAST 3 DAYS AND FORECAST</b><div id="sp-kp"><small>Loading...</small></div><small>Kp measures how disturbed Earth's magnetic field is, from 0 (quiet) to 9 (extreme), in 3-hour blocks. 5 or higher is a geomagnetic storm. Green is below 4, amber is 4 to under 5 (unsettled to active), red is 5 or higher. Solid bars were observed or estimated; faded bars are forecast. Times are your local time.</small></div>
 ${card}<b>GEOMAGNETIC STORM LEVELS (G): the one that matters most for the power grid</b><div class="tw"><table>${rows([
  ['G1 Minor (Kp 5)','Weak power grid fluctuations. Aurora in places like northern Michigan and Maine.'],
  ['G2 Moderate (Kp 6)','High-latitude grids may see voltage alarms; long storms can damage transformers. Aurora as low as New York and Idaho.'],
  ['G3 Strong (Kp 7)','Voltage corrections may be needed. GPS and low-frequency navigation can drop in and out. Aurora as low as Illinois and Oregon.'],
  ['G4 Severe (Kp 8)','Possible widespread voltage control problems; some protection systems may trip parts of the grid by mistake. GPS degraded for hours. Aurora as low as Alabama.'],
  ['G5 Extreme (Kp 9)','Some grid systems may collapse or black out and transformers may be damaged. HF radio may fail in many areas for 1 to 2 days. Aurora seen as low as Florida.']])}</table></div>
  <small>Derby sits at roughly 46 degrees geomagnetic latitude (my estimate), so seeing aurora from home would likely take a G4 or stronger storm, with a clear, dark northern sky.</small></div>
 ${card}<b>THE OTHER TWO SCALES</b><div class="tw"><table>${rows([
  ['R: radio blackouts (R1 to R5)','Caused by solar flares. HF radio and low-frequency navigation suffer on the daylight side of Earth, from brief weak spots at R1 to hours of blackout at R5.'],
  ['S: radiation storms (S1 to S5)','Fast particles from the sun. Mainly a risk to satellites, astronauts and high-latitude flights, and HF radio near the poles.'],
  ['Solar wind speed','How fast the stream from the sun is arriving. Faster wind can stir up the magnetic field more.'],
  ['Bz','The north-south direction of the magnetic field in the solar wind. A strongly negative (southward) number lets more energy in and favors storms.'],
  ['X-ray flare class','Flare strength: A, B, C, M, X, each step ten times stronger. M and X flares can cause radio blackouts.']])}</table></div>
  <small>Sources: ${['<a href="https://www.swpc.noaa.gov/noaa-scales-explanation" target="_blank" rel="noopener" style="color:#8ecbff">NOAA storm scales</a>','<a href="https://www.swpc.noaa.gov/products/aurora-30-minute-forecast" target="_blank" rel="noopener" style="color:#8ecbff">NOAA aurora forecast</a>','<a href="https://www.swpc.noaa.gov/products/planetary-k-index" target="_blank" rel="noopener" style="color:#8ecbff">NOAA planetary K-index</a>'].join(' · ')}</small></div>`;
 const c=$('sp-globe');let drag=null;
 c.onpointerdown=e=>{drag=[e.clientX,e.clientY,SP.lon,SP.lat];SP.spin=false;c.setPointerCapture(e.pointerId)};
 c.onpointermove=e=>{if(!drag)return;const k=180/c.clientWidth;SP.lon=drag[2]-(e.clientX-drag[0])*k;SP.lat=Math.max(-90,Math.min(90,drag[3]+(e.clientY-drag[1])*k));globeDraw()};
 c.onpointerup=c.onpointercancel=()=>drag=null;
 $('sp-us').onclick=()=>{SP.spin=false;SP.lat=48;SP.lon=-97;globeDraw()};
 $('sp-pole').onclick=()=>{SP.spin=false;SP.lat=90;SP.lon=-97;globeDraw()};
 $('sp-spin').onclick=()=>{SP.spin=!SP.spin};
 setInterval(()=>{if(SP.spin&&!$('v-space').classList.contains('hide')){SP.lon+=1.5;globeDraw()}},100);
 setInterval(()=>{if(!$('v-space').classList.contains('hide'))spaceLoad()},300000);
 fetch('borders.geojson').then(x=>x.json()).then(j=>{SP.land=j.features.flatMap(ft=>{const q=ft.geometry;return q.type==='Polygon'?[q.coordinates[0]]:q.coordinates.map(p=>p[0])});globeDraw()}).catch(()=>{});
}
async function spaceLoad(){
 if(SP.busy)return;SP.busy=true;
 const get=u=>J(SWPC+u).catch(()=>null);
 const [au,sc,kp,sw,mf,xr]=await Promise.all(['json/ovation_aurora_latest.json','products/noaa-scales.json','products/noaa-planetary-k-index-forecast.json','products/summary/solar-wind-speed.json','products/summary/solar-wind-mag-field.json','json/goes/primary/xray-flares-latest.json'].map(get));
 SP.busy=false;
 const tm=t=>new Date(/Z$/.test(t)?t:t+'Z').toLocaleString('en-US',{weekday:'short',hour:'numeric',minute:'2-digit'});
 if(au){SP.aur=au.coordinates.filter(p=>p[2]>=5);$('sp-when').textContent='Aurora forecast for '+tm(au['Forecast Time'])+' (your time).'}else $('sp-when').textContent='Aurora forecast did not load.';
 globeDraw();
 const now=sc&&sc['0'],seen=(kp||[]).filter(x=>x.observed!=='predicted'),k=seen.length?+seen[seen.length-1].kp:null;
 const G=now?+now.G.Scale:null,R=now?+now.R.Scale:null,S=now?+now.S.Scale:null;
 const col=n=>n==null?'#9aa5ad':n>=4?'#ff4a3d':n>=2?'#ffae2b':n>=1?'#35e0f0':'#2bff88';
 const row=(a,b,c)=>`<div class="r"><span>${a}</span><span style="color:${c||'inherit'};font-size:15px">${b}</span></div>`;
 const bz=mf&&mf[0]?mf[0].bz_gsm:null;
 const meaning=G==null?'NOAA scales did not load, so conditions are unknown.':G>=4?'Severe geomagnetic storm. Grid problems are possible. Charge devices, top off water and fuel, and watch SHTF Watch.':G>=3?'Strong storm. Watch the grid readings; GPS may be unreliable.':G>=1?'Minor to moderate storm. No action needed at home.':'Quiet. No space storm impact expected at home.';
 $('sp-now').innerHTML=row('Geomagnetic storm level',G==null?'no data':'G'+G,col(G))+row('Radio blackout level',R==null?'no data':'R'+R,col(R))+row('Radiation storm level',S==null?'no data':'S'+S,col(S))+row('Planetary Kp, latest',k==null?'no data':k.toFixed(1),col(k==null?null:Math.max(0,Math.floor(k)-4)))+row('Solar wind speed',sw&&sw[0]?sw[0].proton_speed+' km/s':'no data')+row('Bz (southward is negative)',bz==null?'no data':bz+' nT',bz!=null&&bz<=-10?'#ffae2b':null)+row('X-ray level now',xr&&xr[0]?esc(String(xr[0].current_class)):'no data')+`<div style="margin-top:6px"><b>What it means:</b> ${meaning}</div>`;
 $('sp-fc').innerHTML=sc?`<div class="tw"><table><tr><th>Date (UTC)</th><th>Geomagnetic storm</th><th>Radio blackout chance (R1-R2 / R3+)</th><th>Radiation storm chance</th></tr>${['1','2','3'].map(i=>{const d=sc[i];if(!d)return'';const gs=d.G.Scale;return`<tr><td>${esc(d.DateStamp)}</td><td style="color:${col(gs==null?null:+gs)}">${gs==null?'no data':+gs?'G'+gs+' '+esc(d.G.Text):'Below G1'}</td><td>${d.R.MinorProb??'?'}% / ${d.R.MajorProb??'?'}%</td><td>${d.S.Prob??'?'}%</td></tr>`}).join('')}</table></div>`:'<small>Forecast did not load.</small>';
 if(kp){const from=Date.now()-3*864e5,B=kp.filter(x=>Date.parse(x.time_tag+'Z')>from);
  $('sp-kp').innerHTML=`<div style="overflow-x:auto"><div style="display:flex;align-items:flex-end;gap:2px;height:150px;min-width:560px;border-bottom:1px solid #1d5560">${B.map(x=>`<div title="${tm(x.time_tag)}: Kp ${x.kp} (${x.observed})" style="flex:1;height:${Math.max(3,x.kp/9*100)}%;background:${x.kp>=5?'#ff4a3d':x.kp>=4?'#ffae2b':'#2bff88'};opacity:${x.observed==='predicted'?.4:1}"></div>`).join('')}</div>
  <div style="display:flex;gap:2px;min-width:560px;font-size:11px">${B.map((x,i)=>`<div style="flex:1;white-space:nowrap;overflow:visible">${i%8===0?new Date(x.time_tag+'Z').toLocaleDateString('en-US',{month:'short',day:'numeric'}):''}</div>`).join('')}</div></div>`}
 else $('sp-kp').innerHTML='<small>Kp history did not load.</small>';
}
function spaceOpen(){spaceBuild();globeDraw();spaceLoad()}
