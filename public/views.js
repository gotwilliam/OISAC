// ===== shared helpers =====
let BORD=null;
const borderP=fetch('borders.geojson').then(r=>r.json()).then(g=>BORD=g).catch(()=>{});
const REF='https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}';
const BASE='https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}';
const US_B=[[[24,-125.5],[50,-66]],[[51,-170],[72,-129]],[[18.5,-161],[22.5,-154]]];
function mkMap(id,view,zoom,labels){const m=L.map(id,{worldCopyJump:true}).setView(view,zoom);m.setMinZoom(2);m.setMaxZoom(10);
 m.createPane('bp').style.zIndex=150;
 borderP.then(()=>BORD&&L.geoJSON(BORD,{pane:'bp',style:{color:'#2f7f8a',weight:.8,fillColor:'#0b1d24',fillOpacity:1},interactive:false}).addTo(m));
 if(labels){m.createPane('lab').style.zIndex=250;m.getPane('lab').style.pointerEvents='none';L.tileLayer(REF,{pane:'lab',minZoom:6,maxZoom:10,attribution:'Labels: Esri, HERE, Garmin, © OpenStreetMap contributors'}).addTo(m);countryNames(m)}
 return m}
const fmtAgo=ts=>{const m=(Date.now()/1000-ts)/60;return m<60?Math.round(m)+'m ago':m<1440?Math.round(m/60)+'h ago':Math.round(m/1440)+'d ago'};
const vbadge=s=>`<span class="vt ${s.status}">${s.status==='VERIFIED'?s.n+' OUTLETS':s.status==='GOVERNMENT'?'GOVERNMENT SOURCE':s.status==='DEVELOPING'?'2 OUTLETS':'1 OUTLET'}</span>`;
function newsLi(c,idp){return `<li id="${idp||'nw'}-${c.ts|0}"><div class="t">${vbadge(c)}<b>${esc(c.title)}</b></div><div class="src">${c.sources.map(s=>link(s.url,s.name)).join(' · ')} · ${fmtAgo(c.ts)}${c.geo?' · '+esc(c.geo.place):''}${c.geo?` · <a href="#" data-ll="${c.geo.lat},${c.geo.lon}">show on map</a>`:''}</div></li>`}

// ===== news data =====
let NEWS=null,nwFilter={VERIFIED:1,GOVERNMENT:1,DEVELOPING:0,SINGLE:0};
const nwLayer=L.layerGroup();
(function(){const l=document.createElement('label');l.innerHTML='<input type="checkbox" data-k="nw">Verified news';$('layers').appendChild(l);LAYERS.push(['nw','Verified news',nwLayer,0])})();
async function loadNews(){try{const d=await J(API+'/api/news');if(!d.ok)throw 0;NEWS=d;
 const ok=d.items.filter(i=>i.status==='VERIFIED'||i.status==='GOVERNMENT');
 nwLayer.clearLayers();ok.filter(i=>i.geo).forEach(i=>{const g=i.geo;L.circleMarker([g.lat,g.lon],{radius:5,color:'#ffffff',weight:1.5,fillColor:'#ffffff',fillOpacity:.35}).bindPopup(`<b>${esc(i.title)}</b><br>${i.status==='GOVERNMENT'?'Government source':i.n+' outlets'} · ${fmtAgo(i.ts)}<br>${i.sources.slice(0,3).map(s=>link(s.url,s.name)).join(' · ')}`).addTo(nwLayer)});
 // update conflict markers: pulse + news line
 const today=Date.now()/1000-86400;
 CONFLICTS.forEach(c=>{const hits=ok.filter(i=>i.geo&&i.geo.conflict===c.id&&i.ts>=today);const li=document.getElementById('cf-'+c.id);if(li){li.querySelector('.nwx')?.remove();if(hits.length)li.querySelector('.cfx').insertAdjacentHTML('afterbegin',`<div class="nwx"><span class="vt VERIFIED">${hits.length} VERIFIED IN 24H</span> ${esc(hits[0].title)}<br></div>`)}
  const m=window.cfMk&&window.cfMk[c.id];if(m&&m._path){m._path.classList.toggle('pulse',hits.length>0)}});
 ok.slice(0,3).forEach(i=>ticker.push(['NEWS',i.title.slice(0,100),false]));renderTicker();
 renderNews();if(CM.on)cmNews();if(window.beNews)beNews()}catch(e){$('nw').innerHTML='<li class="empty">News feeds unavailable</li>'}}
function renderNews(){if(!NEWS)return;
 $('nw-f').innerHTML=[['VERIFIED','VERIFIED 3+'],['GOVERNMENT','GOVERNMENT'],['DEVELOPING','2 OUTLETS'],['SINGLE','1 OUTLET']].map(([k,t])=>`<button data-k="${k}" class="${nwFilter[k]?'on':''}">${t} (${NEWS.items.filter(i=>i.status===k).length})</button>`).join('');
 const it=NEWS.items.filter(i=>nwFilter[i.status]);
 $('nw-n').textContent=`${NEWS.feeds_ok.length} of ${NEWS.feeds_all.length} feeds reporting, last 48 hours. Stories are grouped by headline similarity; verification counts distinct outlets. Government items come straight from the issuing body.`;
 $('nw').innerHTML=it.slice(0,120).map(c=>newsLi(c)).join('')||'<li class="empty">No items for this filter</li>'}
$('nw-f').onclick=e=>{const b=e.target.closest('button');if(!b)return;nwFilter[b.dataset.k]^=1;renderNews()};
function showOnMap(ll){const[a,b]=ll.split(',').map(Number);document.querySelector('#tabs button[data-t="all"]').click();layerOn('nw');setTimeout(()=>{map.invalidateSize();map.flyTo([a,b],5,{duration:.8});document.getElementById('map').scrollIntoView({behavior:'smooth',block:'center'})},100)}
document.addEventListener('click',e=>{const a=e.target.closest('a[data-ll]');if(a){e.preventDefault();showOnMap(a.dataset.ll)}});

// ===== combat maps =====
const THEATERS=[
{id:'ukraine',n:'Ukraine',c:[48.6,35.5],z:6,cf:'ukraine',live:true,info:'War day about 1,760. Heaviest fighting reported at Pokrovsk and Kostiantynivka; Ukraine striking Crimea logistics; Russia hitting the grid.',
 loc:[['Pokrovsk',48.28,37.18,'Heaviest clashes reported'],['Kostiantynivka',48.53,37.71,'Heaviest clashes reported'],['Kerch Bridge',45.31,36.51,'Struck again, Dec 2026'],['Sulina (Romania)',45.16,29.65,'Drones reported over Romanian waters Dec 18'],['Kyiv',50.45,30.52,'Car bombing killed a military commander']],
 links:[['ISW daily assessment','https://understandingwar.org/research/russia-ukraine/russian-offensive-campaign-assessment-december-19-2026/'],['DeepState map','https://deepstatemap.live'],['Ukrinform front report','https://www.ukrinform.net/rubric-ato']]},
{id:'iran',n:'Iran / Strait of Hormuz',c:[27.5,53],z:6,cf:'iran',info:'The US and Israel resumed strikes on Iran on Jan 1, 2027, and Iran fired back. This is an air war with no front line; strike markers below update automatically. US blockade of Iran since Apr 13.',
 loc:[['Strait of Hormuz',26.6,56.3,'Traffic about 10% of normal'],['Fujairah (UAE)',25.12,56.33,'Attacks widened to Oman and Fujairah'],['Basra (Iraq)',30.5,47.8,'Pumping halted by drone strike Dec 20'],['Bandar Abbas',27.18,56.27,'Iranian port on the strait'],['Kharg Island',29.23,50.31,'Iranian oil export terminal']],
 links:[['Reuters: tanker attacks','https://www.reuters.com/business/energy/iran-hits-least-eight-oil-tankers-day-sources-say-2026-12-17/'],['Hormuz traffic tracker','https://hormuz.now/faq'],['Al Jazeera on shipping','https://www.aljazeera.com/news/2026/12/19/iran-targets-ship-to-ship-transfers-can-it-drive-down-hormuz-shipping']]},
{id:'gaza',n:'Gaza and Lebanon',c:[32.2,35.2],z:8,cf:'gaza',info:'Gaza ceasefire since Oct 10, 2025 with continuing strikes. Israeli forces hold behind the Yellow Line; the exact line is not drawn because no open dataset exists. Lebanon ceasefire since Apr 16 is contested; UNIFIL phased withdrawal begins Dec 31.',
 loc:[['Rafah',31.29,34.25,'Stabilization force of about 500 expected in January'],['Gaza City',31.5,34.47,''],['Khan Younis',31.34,34.3,''],['South Lebanon',33.2,35.4,'Israeli strikes continue'],['Bekaa Valley',33.85,35.95,'Israeli strikes continue'],['Beirut',33.89,35.5,'Hezbollah rally Dec 20']],
 links:[['AP, Dec 20','https://apnews.com/article/mideast-jordan-church-attack-gaza-israel-eisenkot-december-20-2026-0efe534fcfd665b91bb13676cf8f85ee'],['Critical Threats','https://www.criticalthreats.org']]},
{id:'sudan',n:'Sudan',c:[13.5,29],z:5,cf:'sudan',info:'Army pushing in Kordofan; El Obeid under pressure and drone strikes; drone attacks on Khartoum. About 383,000 displaced from Kordofan. Control lines are not drawn: no open dataset.',
 loc:[['El Obeid',13.18,30.22,'Under pressure and drone strikes'],['Khartoum',15.5,32.56,'Drone attacks'],['Kordofan',12,29.5,'Army offensive; 383,000 displaced'],['Darfur',13.5,25,'']],
 links:[['Fides','https://www.fides.org/en/news/78047'],['Sudan Media Forum','https://sudanmediaforum.org/wp-content/uploads/2026/12/Sudans-War_-32-Civilian-Lives-Lost-Every-Day-_-14-December-2026-2.pdf']]},
{id:'yemen',n:'Yemen and Red Sea',c:[16,44],z:6,cf:'yemen',info:'Saudi-led strikes on Sanaa; Houthi missiles and drones at Riyadh and Jazan; battle for Taiz since Dec 10; drone on Aden killed 4 on Dec 12.',
 loc:[['Sanaa',15.35,44.2,'Saudi-led strikes'],['Taiz',13.58,44.02,'Battle since Dec 10'],['Aden',12.8,45.03,'Drone strike killed 4 on Dec 12'],['Jazan (Saudi)',16.9,42.55,'Houthi missiles and drones'],['Riyadh',24.7,46.7,'Targeted by Houthi launches']],
 links:[['AP, Dec 15','https://apnews.com/article/saudi-arabia-yemen-houthis-strait-hormuz-december-15-2026-eb82c77adf0e1bda46ce251a1779ed60']]},
{id:'myanmar',n:'Myanmar',c:[21.5,96],z:6,cf:'myanmar',info:'ACLED calls it the most fragmented conflict, with 50+ armed groups and about 11,800 fatalities in its 2026 report. No open control-line dataset is loaded.',loc:[],links:[['ACLED report coverage','https://www.thehindu.com/news/international/political-violence-surges-16-in-2026-exposes-14-billion-people-to-conflict-acled/article71814551.ece']]},
{id:'drc',n:'DR Congo (east)',c:[-1.5,28.8],z:6,cf:'drc',info:'M23 and ADF fighting in the east. ADF, linked to the Islamic State group, attacked worshippers at Komanda in July 2025 (at least 38 killed).',loc:[['Goma',-1.68,29.22,'M23 area'],['Komanda',1.35,29.78,'ADF attack on vigil, Jul 2025']],links:[['CFR tracker','https://www.cfr.org/global-conflict-tracker/dashboard']]}];
const CM={on:false,map:null,layer:null,cur:null};
const cmCol={occupied:'#ff4a3d',liberated:'#2bff88',unknown:'#8a9aa0'};
async function cmSelect(id){const t=THEATERS.find(x=>x.id===id);CM.cur=t;
 [...$('cm-f').children].forEach(b=>b.classList.toggle('on',b.dataset.id===id));
 if(!CM.map){CM.map=mkMap('cmap',t.c,t.z,true);CM.layer=L.layerGroup().addTo(CM.map)}
 CM.map.invalidateSize();CM.map.setView(t.c,t.z);CM.layer.clearLayers();t.fit=false;if(cmSL){cmSL.clearLayers();$('cm-sl').innerHTML='';$('cm-toll').innerHTML='';$('cm-st').textContent='Checking for strikes...'}
 let leg='';
 if(t.live){leg='Loading front line...';try{const d=await J(API+'/api/frontline/ukraine');if(!d.ok)throw 0;
   const order={unknown:0,liberated:1,occupied:2};d.polys.sort((a,b)=>order[a.kind]-order[b.kind]).forEach(p=>{L.polygon(p.c.map(r=>r.map(q=>[q[1],q[0]])),{color:cmCol[p.kind],weight:p.kind==='occupied'?1.2:1,fillColor:cmCol[p.kind],fillOpacity:p.kind==='occupied'?.22:.3}).bindPopup(esc(p.name)).addTo(CM.layer)});
   d.points.forEach(p=>{if(p.kind==='attack')L.marker(p.ll,{icon:L.divIcon({className:'',html:'<div style="color:#ffae2b;font-size:16px;text-shadow:0 0 3px #000">&#10148;</div>',iconSize:[16,16]})}).bindPopup('Direction of attack<br><small>'+esc(p.name)+'</small>').addTo(CM.layer);else L.circleMarker(p.ll,{radius:4,color:'#4aa8ff',weight:1,fillOpacity:.6}).bindPopup(esc(p.name)).addTo(CM.layer)});
   leg=`<span style="color:#ff4a3d">Red</span> occupied territory (the edge is the front line), <span style="color:#2bff88">green</span> liberated, gray unknown status, orange arrows direction of attack, blue dots units. Source: DeepState, an independent Ukrainian open-source project, as of ${esc(d.asof||'')}. Not a government source; cross-check with ISW.`}catch(e){leg='Front-line feed unavailable right now.'}}
 else leg='No open front-line dataset exists for this theater, so no line is drawn. Gray dots are background places.';
 t.loc.forEach(l=>L.circleMarker([l[1],l[2]],{radius:3,color:'#8a9aa0',weight:1,fillColor:'#8a9aa0',fillOpacity:.5}).bindPopup(`<b>${esc(l[0])}</b><br>Background note: ${esc(l[3])}`).addTo(CM.layer));
 const cf=CONFLICTS.find(c=>c.id===t.cf);
 $('cm-leg').innerHTML=leg;
 $('cm-info').innerHTML=`<div class="cmi"><h3>${esc(t.n)}</h3><p><span class="st ${cf.s}">${cf.s.toUpperCase()}</span> ${TN[cf.t]} · since ${esc(cf.since)}</p><p>${esc(t.info)}</p><p>${t.links.map(l=>link(l[1],l[0])).join(' · ')}</p></div>`;
 cmStrikes();cmNews()}
/* automatic strike markers: red major, orange minor */
const CM_LAND={iran:['IR'],ukraine:[],gaza:['PS','LB'],sudan:['SD'],yemen:['YE'],myanmar:['MM'],drc:[]};
let cmSL=null;
async function cmStrikes(){const t=CM.cur;if(!t||!CM.map)return;
 if(!$('cm-st'))$('cm-leg').insertAdjacentHTML('beforebegin','<div class="note" id="cm-st">Checking for strikes...</div>');
 if(!$('cm-sl'))$('cm-news').previousElementSibling.insertAdjacentHTML('beforebegin','<h3>Casualties and damage reported</h3><div class="note">Figures as news outlets report them, not added together or estimated here. Early counts often change.</div><ul class="feed nl" id="cm-toll" style="max-height:340px;overflow:auto"></ul><h3>Strikes, last 48 hours (automatic)</h3><ul class="feed nl" id="cm-sl" style="max-height:300px;overflow:auto"></ul>');
 if(!cmSL)cmSL=L.layerGroup().addTo(CM.map);
 let d;try{d=await J(API+'/api/strikes');if(!d.ok)throw 0}catch(e){if(CM.cur!==t)return;cmSL.clearLayers();$('cm-sl').innerHTML='';$('cm-toll').innerHTML='';$('cm-st').innerHTML='<b style="color:#ffae2b">NO DATA.</b> The strike check could not run. This does not mean there were no strikes.';return}
 const land=await bordersData().catch(()=>null);
 if(CM.cur!==t)return;cmSL.clearLayers();
 const list=d.items.filter(x=>x.th===t.id),col=x=>x.major?'#ff4a3d':'#ffae2b';
 if(land&&list.length)L.geoJSON({type:'FeatureCollection',features:land.features.filter(f=>(CM_LAND[t.id]||[]).includes(f.properties.iso))},{interactive:false,style:{color:'#ff4a3d',weight:1,fillColor:'#ff4a3d',fillOpacity:.08}}).addTo(cmSL);
 const when=s=>new Date(s*1000).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
 const toll=(d.toll||[]).filter(x=>x.th===t.id);
 const tl=x=>`<li><div class="t"><span class="vt" style="border-color:${x.n>1?'#2bff88':'#8a9aa0'};color:${x.n>1?'#2bff88':'#8a9aa0'}">${x.n>1?x.n+' OUTLETS':'1 OUTLET'}</span><b>${esc(x.place)}: ${esc(x.label)}</b></div><div class="note">"${esc(x.quote)}"${x.origin?' · Traces to '+esc(x.origin)+'; not independently checked.':''}</div><div class="src">${x.src.map(s=>link(s.url,s.name)).join(' · ')}</div></li>`;
 const ok=toll.filter(x=>x.n>1),one1=toll.filter(x=>x.n<2);
 const open1=$('cm-toll').querySelector('details')?.open??true;
 $('cm-toll').innerHTML=(ok.map(tl).join('')||'<li class="empty">No figure or damage report is carried by two outlets yet.</li>')+(one1.length?`<li><details${open1?' open':''}><summary>${one1.length} more from only one outlet (unconfirmed)</summary><ul class="feed nl">${one1.slice(0,25).map(tl).join('')}</ul></details></li>`:'');
 const phone=$('cmap').clientWidth<600;
 const area=x=>(x.areas||[]).length?'Area reported hit: '+x.areas.map(a=>esc(a.name)+' ('+link(a.src[0].url,a.n>1?a.n+' outlets':'1 outlet, '+a.src[0].name)+')').join(', '):'Area reported hit: exact spot not named yet';
 list.forEach((x,i)=>{L.circleMarker(x.ll,{radius:x.major?28:19,color:col(x),weight:1,dashArray:'4 4',fillColor:col(x),fillOpacity:.15,interactive:false}).addTo(cmSL);x.m=L.circleMarker(x.ll,{radius:x.major?11:7,color:col(x),weight:2,fillColor:col(x),fillOpacity:.55}).bindPopup(`<b>${esc(x.city)}</b> · ${x.major?'Major':'Minor'} strike report<br>${x.gov?'Government source':x.n+' outlets'} · ${when(x.ts)}<br>${area(x)}<br>${x.src.map(s=>link(s.url,s.name)).join(' · ')}`).bindTooltip(esc(x.city),{permanent:!phone||x.major,direction:{Qom:'bottom',Karaj:'top',Jerusalem:'bottom','Tel Aviv':'top'}[x.city]||(i%2?'left':'right'),offset:[0,0],className:'cm-lbl'}).addTo(cmSL)});
 const home=phone&&t.id==='iran'?list.filter(x=>x.ll[1]>43):list;
 if(home.length&&!t.fit){t.fit=true;CM.map.fitBounds(home.map(x=>x.ll),{padding:phone?[30,30]:[40,40],maxZoom:t.z})}
 $('cm-sl').innerHTML=list.map(x=>`<li><div class="t"><span class="vt" style="border-color:${col(x)};color:${col(x)}">${x.major?'MAJOR':'MINOR'}</span><b>${esc(x.city)}</b> <small>${x.gov?'government source':x.n+' outlets'} · ${when(x.ts)}</small></div><div class="note">${area(x)}</div><div class="src">${x.src.map(s=>link(s.url,s.name)).join(' · ')}</div></li>`).join('')||'<li class="empty">No city here has two outlets reporting a strike. This is not proof there were none.</li>';
 const one=(d.single||{})[t.id]||0;
 $('cm-st').innerHTML=`<span style="color:#ff4a3d">● Major</span> (two outlets describe heavy damage, many deaths or a key target) · <span style="color:#ffae2b">● Minor or scale not confirmed</span>. Shaded circles only mark the city; they are not the size of the damage. Read automatically from news, not checked by a person; dates are report times. ${one?one+' more place'+(one>1?'s':'')+' reported by only one outlet (not shown). ':''}Checked ${when(d.checked)}; ${d.answered} of ${d.total} feeds answered. Refreshes every 5 minutes.`}
setInterval(()=>{if(CM.on&&!$('v-combat').classList.contains('hide'))cmStrikes()},300000);
function cmNews(){if(!NEWS||!CM.cur)return;const it=NEWS.items.filter(i=>i.geo&&i.geo.conflict===CM.cur.cf&&(i.status==='VERIFIED'||i.status==='GOVERNMENT'||i.status==='DEVELOPING')).slice(0,15);
 $('cm-news').innerHTML=it.map(c=>newsLi(c,'cm')).join('')||'<li class="empty">No multi-outlet reports in the last 48 hours</li>'}
$('cm-f').innerHTML=THEATERS.map(t=>`<button data-id="${t.id}">${t.n.toUpperCase()}</button>`).join('');
$('cm-f').onclick=e=>{const b=e.target.closest('button');if(b)cmSelect(b.dataset.id)};

// ===== Blind Eye =====
const OD='https://www.opendoorsus.org/persecution/trends',USC='https://www.uscirf.gov/sites/default/files/2026-03/USCIRF%202026%20Annual%20Report%20Nigeria.pdf';
const BE_INC=[
{d:'Dec 28, 2026',p:'Bokkos, Plateau (Nigeria)',ll:[9.3,9.0],k:'1 (assistant pastor)',w:'An assistant pastor of the Church of Christ in Nations was ambushed and killed by armed men while returning from his farm. The reports do not establish a motive.',v:'TWO',s:[['BusinessDay Nigeria','https://businessday.ng/news-2/article/armed-men-kill-cocin-pastor-in-plateau/'],['Leadership','https://leadership.ng/benue-plateau-killings-north-central-youths-demand-urgent-security-action/']]},
{d:'Dec 26, 2026',p:'Ipom, Benue (Nigeria)',ll:[7.2,8.13],k:'4 (police) to 10 (residents)',w:'Night raid on a farming village. Residents say the dead were Christians and blame Fulani militants; authorities have not confirmed who did it or why.',v:'TWO',s:[['Latin Times','https://www.latintimes.com/benue-ipom-boxing-day-attack-death-toll-603592'],['TruthNigeria','https://truthnigeria.com/2026/12/breaking-fulani-jihadists-kill-10-christians-in-boxing-day-massacre-in-benue/']]},
{d:'Dec 20, 2026',p:'Manlia, Niassa (Mozambique)',ll:[-13.9,37.8],k:'at least 34 beheaded; 16 missing',w:'Gunmen raided Christian worshippers during Sunday prayers and abducted about 50 men. At least 34 were later found beheaded. Two others were reported shot dead. Islamic State Mozambique is suspected.',v:'GOV',s:[['US State Department statement (BNO)','https://bnonews.com/index.php/2026/12/u-s-condemns-beheading-of-34-christians-in-mozambique/'],['BBC','https://www.bbc.co.uk/news/articles/cm3vvwq30vx2o'],['CBS News','https://www.cbsnews.com/news/mozambique-confirms-attacks-reported-beheadings-christians/'],['Vatican News','https://www.vaticannews.va/en/church/news/2026-12/mozambique-more-than-30-christians-killed-in-attack-on-manlia.html']]},
{d:'Dec 11, 2026',p:'Mama, Nasarawa (Nigeria)',ll:[8.5,8.3],k:'6 (reported)',w:'Rev. Bitrus Anyiza of St. John\'s Anglican Church killed with five others, attributed to Fulani assailants by a church member.',v:'TWO',s:[['Anglican Ink','https://anglican.ink/2026/12/22/anglican-priest-among-six-christians-killed-in-nigerias-nasarawa-state/'],['Christian Post via MSN','https://www.msn.com/en-us/news/other/7-countries-where-christians-faced-severe-persecution-in-2026/ar-AA2jZX7E']]},
{d:'Dec 2–6, 2026',p:'Barkin Ladi and Bokkos, Plateau (Nigeria)',ll:[9.53,8.9],k:'80 to 134',w:'Armed attacks on mostly Christian villages; thousands displaced. Counts differ: at least 80 (France 24 and Amnesty), 106 (local youth group), 134 (joint Catholic, emergency agency and Red Cross assessment).',v:'THREE',s:[['Church Gazette','https://www.churchgazette.com/world/nigeria-plateau-state-attacks-at-least-80-killed-20261209-101471.html'],['Evangelical Focus','https://evangelicalfocus.com/world/36711/over-130-killed-in-attacks-on-christian-communities-in-nigeria-including-a-pastor-burnt-alive'],['Tally comparison via MSN','https://www.msn.com/en-us/news/other/what-nigeria-s-christmas-attack-warning-means-for-washington-s-promise-to-christians/ar-AA2kkopZ']]},
{d:'Jun 2025',p:'Yelwata, Benue (Nigeria)',ll:[7.85,8.75],k:'about 200 to 258',w:'Fulani militants attacked displaced Christians at a Catholic mission over about four hours.',v:'GOV',s:[['USCIRF (US government commission)',USC],['Open Doors Hong Kong','https://www.opendoors.org.hk/en-hk/news/wwl2026-overview']]},
{d:'Mar 2025',p:'Plateau State (Nigeria)',ll:[9.2,9.2],k:'at least 52',w:'Fulani militants attacked Christian villages and forced many to flee.',v:'GOV',s:[['USCIRF',USC]]},
{d:'Sep 2025',p:'Enugu State (Nigeria)',ll:[6.45,7.5],k:'1 (priest)',w:'Father Matthew Eya shot dead in his vehicle by gunmen on a motorcycle.',v:'GOV',s:[['USCIRF 2026 report','https://www.uscirf.gov/sites/default/files/2026-08/USCIRF_2026_AR.pdf']]},
{d:'Oct 2025',p:'Kaduna State (Nigeria)',ll:[10.5,7.45],k:'1 (pastor), 20 abducted',w:'Militants killed Rev. Yahaya Kambasaya and abducted 20 other Christians.',v:'GOV',s:[['USCIRF',USC]]},
{d:'Sep 2025',p:'Kwara State (Nigeria)',ll:[8.5,4.6],k:'1 (pastor)',w:'Pastor James Issa kidnapped and killed despite a ransom being paid.',v:'GOV',s:[['USCIRF',USC]]},
{d:'Jul 2025',p:'Komanda, Ituri (DR Congo)',ll:[1.35,29.78],k:'at least 38',w:'ADF, linked to the Islamic State group, attacked worshippers at a midnight vigil.',v:'ONE',s:[['Open Doors advocacy report','https://media.opendoorsuk.org/document/pdf/WWL-2026-Advocacy-Report.pdf']]},
{d:'Jun 22, 2025',p:'Mar Elias Church, Damascus (Syria)',ll:[33.51,36.29],k:'22 to 25',w:'Suicide bombing during a service; 63 wounded. Counts differ between sources.',v:'TWO',s:[['Open Doors US',OD],['Christian Post via MSN','https://www.msn.com/en-us/news/other/7-countries-where-christians-faced-severe-persecution-in-2026/ar-AA2jZX7E']]},
{d:'2023–2025',p:'Khartoum and Omdurman (Sudan)',ll:[15.55,32.5],k:'n/a',w:'RSF destroyed the Sudan Presbyterian Evangelical Church, the Anglican Cathedral, Gereif West Bible School and an Omdurman church; the army later bulldozed a Pentecostal complex.',v:'TWO',s:[['Open Doors advocacy report','https://media.opendoorsuk.org/document/pdf/WWL-2026-Advocacy-Report.pdf'],['Christianity Today','https://www.christianitytoday.com/2026/01/christian-persecution-2026-countries-open-doors-watch-list/']]},
{d:'WWL 2026 period',p:'Burkina Faso',ll:[12.4,-1.5],k:'at least 150',w:'More than 100 churches or Christian properties destroyed or closed by militant Islamist activity.',v:'TWO',s:[['Open Doors advocacy report','https://media.opendoorsuk.org/document/pdf/WWL-2026-Advocacy-Report.pdf'],['Christianity Today','https://www.christianitytoday.com/2026/01/christian-persecution-2026-countries-open-doors-watch-list/']]}];
const BE_ASOF='2027-01-01';
const vlab={THREE:['3+ SOURCES','VERIFIED'],GOV:['GOVERNMENT-VERIFIED','VERIFIED'],TWO:['2 SOURCES','DEVELOPING'],ONE:['1 SOURCE, UNVERIFIED','SINGLE']};
const BE_T=[
['Nigeria','7 / 89','3,490','Fulani militants, Boko Haram (JAS), ISWAP, other extremist groups; USCIRF says nonstate actors commit most violations and victims include Muslims too','Open Doors; USCIRF'],
['Sudan','4 / 92','n/a','Both the army and the RSF; hundreds of churches damaged','Open Doors; Christianity Today'],
['Somalia','2 / 94','n/a','Islamist militancy (al-Shabaab) in a long conflict','Open Doors'],
['Mali','15 / max violence score','n/a','Militant Islamist groups; attacks on churches and forced displacement outside Bamako','Open Doors'],
['Burkina Faso','16','150','Militant Islamist groups; 100+ churches or properties destroyed or closed','Open Doors'],
['DR Congo','29','339','ADF (Islamic State-linked) in North Kivu, Ituri, South Kivu','Open Doors; Christianity Today'],
['Niger','26','n/a','Among the most prominent for church-property attacks','Christianity Today'],
['Syria','6 / 90','27','Violence after the change of government; Damascus church bombing, Jun 2025','Open Doors'],
['China','17','n/a','State restrictions; about 1,000 church properties attacked or closed','Open Doors'],
['Mozambique','39','34+ (Manlia, Dec 2026; after the WWL period)','Islamic State Mozambique suspected; insurgency in Cabo Delgado spreading into Niassa','Open Doors WWL 2026; news reports'],
['Others on the list','','','Eritrea 5, Yemen 3, Pakistan 8, Libya 9, Iran 10, Afghanistan 11, India 12, Myanmar 14, CAR 22, Mexico 30, Ethiopia 36, Cameroon 37, Chad 48; killings not itemized here','Open Doors WWL 2026']];
function hbars(id,rows,max,unit){$(id).innerHTML=rows.map(r=>`<div class="hb"><span class="l">${esc(r[0])}</span><span class="b"><i style="width:${Math.max(2,r[1]/max*100)}%;${r[2]?'background:'+r[2]:''}"></i></span><span class="v">${r[1].toLocaleString()}</span></div>`).join('')}
const BE={map:null,done:false};
async function beAuto(){if(!$('be-a'))return;let d;try{d=await J(API+'/api/christian_reports');if(!d.ok)throw 0}catch(e){
  $('be-a-n').innerHTML='<b style="color:#ffae2b">NO DATA.</b> The automatic check could not run. This does not mean there were no attacks.';$('be-a').innerHTML='';return}
 const day=t=>new Date(t*1000).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
 $('be-a-n').textContent='Headlines from the last 30 days, not reviewed by a person. Dates are report dates. One attack can appear twice, and some can be missed. Checked '+new Date(d.checked*1000).toLocaleString('en-US')+'; '+d.answered+' of '+d.total+' sources answered'+(d.failed.length?' (no answer: '+d.failed.join(', ')+')':'')+'.';
 $('be-a').innerHTML=d.items.map(c=>`<li><div class="t"><span class="vt ${c.verified?'VERIFIED':'SINGLE'}">${c.gov?'GOVERNMENT SOURCE':c.verified?c.n+' OUTLETS':'UNVERIFIED · '+c.n+(c.n>1?' OUTLETS':' OUTLET')}</span><b>${esc(c.title)}</b></div><div class="src">${esc(c.place||'Place not stated')} · reported ${day(c.ts)} · ${c.src.map(s=>link(s.url,s.name)).join(' · ')}</div></li>`).join('')||'<li class="empty">No matching headlines from the sources that answered. This is not proof there were no attacks.</li>'}
setInterval(()=>{if(BE.done)beAuto()},600000);
function blindInit(){if(BE.done){BE.map.invalidateSize();beAuto();return}BE.done=true;
 $('be-k').insertAdjacentHTML('afterend','<h3>New reports (automatic)</h3><div class="note" id="be-a-n">Checking...</div><ul class="feed nl" id="be-a" style="max-height:340px;overflow:auto"></ul>');
 beAuto();
 $('be-k').innerHTML=[['4,849','Christians killed for their faith, WWL 2026 period (Oct 2024 to Sep 2025)'],['3,490','of them in Nigeria (about 72%)'],['93%','in sub-Saharan Africa (4,491)'],['3,632','church properties attacked or closed (down from 7,679)'],['224,129','forced from their homes'],['388 million','face high levels of persecution']].map(k=>`<div><b>${k[0]}</b><span>${k[1]}</span></div>`).join('');
 BE.map=mkMap('bmap',[3,20],3,true);
 const age=Math.floor((Date.now()-Date.parse(BE_ASOF+'T12:00:00'))/864e5);
 $('v-blind').querySelector('.vh').insertAdjacentHTML('afterend',`<div class="note"${age>7?' style="color:#ffae2b;font-weight:700"':''}>The Incidents list and map are updated by hand; New reports is automatic. Last reviewed ${BE_ASOF}${age>7?' ('+age+' days ago). It may be missing recent attacks.':'.'}</div>`);
 BE_INC.forEach((x,i)=>{const col=x.v==='GOV'||x.v==='THREE'?'#ff4a3d':x.v==='TWO'?'#ffae2b':'#8a9aa0';L.circleMarker(x.ll,{radius:8,color:col,weight:2,fillColor:col,fillOpacity:.4}).bindPopup(`<b>${esc(x.p)}</b> · ${esc(x.d)}<br>Killed: ${esc(x.k)}<br>${esc(x.w)}<br><a href="#" onclick="document.getElementById('be-${i}').scrollIntoView({block:'center'});return false" style="color:#2bff88">Show in list ↓</a>`).on('click',()=>{const e=$('be-'+i);e.scrollIntoView({block:'center',behavior:'smooth'});e.classList.add('flash');setTimeout(()=>e.classList.remove('flash'),5000)}).addTo(BE.map)});
 $('be-i').innerHTML=BE_INC.map((x,i)=>`<li id="be-${i}"><div class="t"><span class="vt ${vlab[x.v][1]}">${vlab[x.v][0]}</span><b>${esc(x.p)}</b> <small>${esc(x.d)} · killed: ${esc(x.k)}</small></div><div>${esc(x.w)}</div><div class="src">${x.s.map(s=>link(s[1],s[0])).join(' · ')}</div></li>`).join('');
 hbars('be-c1',[['Nigeria',3490],['DR Congo',339],['Burkina Faso',150],['Syria',27],['All others',843,'#8a9aa0']],3490);
 hbars('be-c2',[['Apr 6',1402],['Jun 30',2550],['Aug 31',3083],['Oct 28 (low)',3506]],3600);
 hbars('be-c3',[['WWL 2025',7679,'#8a9aa0'],['WWL 2026',3632]],7679);
 $('be-c2').insertAdjacentHTML('beforeend','<div class="note">Intersociety is an advocacy group; its counts are unverified and its upper estimate for Oct 28 is 4,300. '+link('https://www.mediajury.org/topics/intersociety-says-3-083-christians-were-killed-for-their-faith-in-nigeria-in-eight-months','Media Jury review')+'</div>');
 $('be-c3').insertAdjacentHTML('beforeend','<div class="note">China accounts for about 1,000 of the 2026 figure; Nigeria, China and Niger lead. '+link('https://www.christianitytoday.com/2026/01/christian-persecution-2026-countries-open-doors-watch-list/','Christianity Today')+'</div>');
 $('be-t').innerHTML='<tr><th>Country</th><th>WWL rank / score</th><th>Killed</th><th>Perpetrators as attributed</th><th>Source</th></tr>'+BE_T.map(r=>`<tr>${r.map(c=>`<td>${esc(c)}</td>`).join('')}</tr>`).join('');
 $('be-cav').innerHTML='Reading these numbers: Open Doors counts Christians killed because of their faith and is an advocacy organization; USCIRF is a US government commission and says '+link(USC,'nonstate actors commit most violations in Nigeria and victims include Muslims, Christians and others')+'. Experts dispute root causes (farmer-herder land conflict, banditry, jihadist insurgency, religion) according to '+link('https://www.christianitytoday.com/2026/01/christian-persecution-2026-countries-open-doors-watch-list/','Christianity Today')+'. USCIRF estimates about 53,000 Nigerian civilians killed in targeted violence since 2009, about 21,000 in the last five years, across all faiths. Open Doors names Islamic oppression as the main driver in most African countries listed; India, China and North Korea are driven by other ideologies or the state.';
 usInit();
 beNews()}
window.beNews=function(){if(!NEWS||!$('be-n'))return;const re=/church|christian|pastor|priest|clergy|bishop|worshipp|missionar/i;const it=NEWS.items.filter(i=>re.test(i.title)).slice(0,12);
 $('be-n').innerHTML=it.map(c=>newsLi(c,'bn')).join('')||'<li class="empty">No church or Christian-related stories in the last 48 hours from the monitored outlets</li>'};

// ===== Sources tab =====
function srcInit(){const G=[
['Verification rule',null,'A story is VERIFIED when 3 or more distinct outlets report it. Items from a government or intergovernmental body (UN, UK Government, US Department of Defense, White House) are marked GOVERNMENT SOURCE and accepted at the origin. Stories with 1 or 2 outlets are shown only when you turn those filters on. Curated entries (conflicts, Blind Eye) show their source count on each row.'],
['News outlets',(NEWS?NEWS.feeds_all.filter(n=>!NEWS.gov.includes(n)):['BBC','Al Jazeera','NPR','The Guardian','DW','France 24','New York Times','Sky News','CBS News','ABC News','Politico','Ukrinform']).map(n=>[n,'']),null],
['Government feeds',[['UN News','https://news.un.org'],['UK Government','https://www.gov.uk/search/news-and-communications'],['US Department of Defense','https://www.defense.gov'],['The White House','https://www.whitehouse.gov/news'],['USCIRF (US Commission on International Religious Freedom)','https://www.uscirf.gov'],['CISA','https://www.cisa.gov'],['NOAA SWPC','https://www.swpc.noaa.gov'],['National Weather Service','https://www.weather.gov'],['USGS Earthquakes','https://earthquake.usgs.gov'],['FAA NAS Status','https://nasstatus.faa.gov']],null],
['Conflicts and combat maps',[['Council on Foreign Relations tracker','https://www.cfr.org/global-conflict-tracker/dashboard'],['Institute for the Study of War','https://understandingwar.org'],['DeepState (front line)','https://deepstatemap.live'],['ACLED','https://acleddata.com'],['WarMonit','https://warmonit.com/conflicts'],['Hormuz traffic tracker','https://hormuz.now/faq'],['Reuters','https://www.reuters.com'],['Washington Post','https://www.washingtonpost.com'],['Fides','https://www.fides.org'],['Critical Threats','https://www.criticalthreats.org']],null],
['Blind Eye',[['Open Doors World Watch List 2026','https://www.opendoorsus.org/persecution/trends'],['Open Doors advocacy report','https://media.opendoorsuk.org/document/pdf/WWL-2026-Advocacy-Report.pdf'],['USCIRF 2026 annual report','https://www.uscirf.gov/sites/default/files/2026-08/USCIRF_2026_AR.pdf'],['USCIRF Nigeria brief, Oct 2026','https://www.uscirf.gov/sites/default/files/2026-10/2026%20Nigeria%20Country%20Brief_0.pdf'],['Intersociety (advocacy; unverified)','https://intersociety-ng.org'],['Christianity Today','https://www.christianitytoday.com/2026/01/christian-persecution-2026-countries-open-doors-watch-list/'],['Vatican News','https://www.vaticannews.va/en/church/news/2026-01/open-doors-world-watch-list-2026-report-christians-persecuted.html']],null],
['Cyber, hazards, grid',[['ransomware.live','https://www.ransomware.live'],['GDACS (UN/EU disaster alerts)','https://www.gdacs.org'],['ERCOT real-time conditions','https://www.ercot.com/content/cdr/html/real_time_system_conditions.html'],['EIA Grid Monitor','https://www.eia.gov/electricity/gridmonitor/'],['Power Out Map open outage API (county power outages)','https://poweroutmap.com/api/'],['DOE EAGLE-I outage data','https://www.osti.gov/dataexplorer/biblio/dataset/3012826'],['Esri basemap tiles','https://www.esri.com'],['Natural Earth borders','https://www.naturalearthdata.com']],null]];
 $('src').innerHTML=G.map(g=>g[1]===null?`<h4>${esc(g[0])}</h4><p class="note" style="font-size:14px;color:var(--tx)">${esc(g[2])}</p>`:`<h4>${esc(g[0])}</h4><ul>${g[1].map(x=>`<li>${x[1]?link(x[1],x[0]):esc(x[0])}</li>`).join('')}</ul>`).join('')}

// ===== tab hook =====
window.onView=t=>{if(t==='news'){renderNews()}else if(t==='combat maps'){CM.on=true;if(!CM.cur)cmSelect('ukraine');else CM.map.invalidateSize()}else if(t==='blind eye'){blindInit()}else if(t==='sources'){srcInit()}else if(t==='us grid & water'){setTimeout(()=>{GM.invalidateSize();gridData()},50)}};

// ===== US grid and water =====
let GM=null,CTY=null;
function gridInit(){GM=L.map('gmap',{zoomControl:true}).setView([38.5,-96.5],4);GM.setMinZoom(3);GM.setMaxZoom(10);
 L.tileLayer(BASE,{maxNativeZoom:16,maxZoom:12}).addTo(GM);
 GM.createPane('lab').style.zIndex=450;GM.getPane('lab').style.pointerEvents='none';L.tileLayer(REF,{pane:'lab',maxNativeZoom:16,maxZoom:12}).addTo(GM);
 GM.setMaxZoom(12);GM.createPane('cp').style.zIndex=420;
 const gl=L.layerGroup().addTo(GM);let rq=0;
 const ld=()=>{const z=GM.getZoom();if(z<6){gl.clearLayers();return}const b=GM.getBounds(),id=++rq,mv=z<7?345:z<8?230:z<9?115:69;
  const q=new URLSearchParams({where:'VOLTAGE>='+mv,geometry:[b.getWest(),b.getSouth(),b.getEast(),b.getNorth()].join(','),geometryType:'esriGeometryEnvelope',inSR:4326,outSR:4326,spatialRel:'esriSpatialRelIntersects',outFields:'VOLTAGE,OWNER',maxAllowableOffset:.01,resultRecordCount:1500,f:'geojson'});
  fetch('https://services1.arcgis.com/Hp6G80Pky0om7QvQ/arcgis/rest/services/Electric_Power_Transmission_Lines/FeatureServer/0/query?'+q).then(r=>r.json()).then(g=>{if(id!==rq)return;gl.clearLayers();L.geoJSON(g,{pane:'cp',style:f=>{const v=f.properties.VOLTAGE;return{color:v>=500?'#ff4d4d':v>=345?'#ffb020':v>=230?'#37e6ff':'#4cff8a',weight:v>=345?2:1.2,opacity:.8}},onEachFeature:(f,l)=>l.bindTooltip((f.properties.OWNER||'Owner n/a')+' · '+f.properties.VOLTAGE+' kV')}).addTo(gl)}).catch(()=>{})};
 GM.on('moveend',ld);
 fetch('counties.geojson').then(r=>r.json()).then(g=>{CTY=g;gridData()})}
const card=(t,rows,pct,col)=>`<div class="gc"><b>${t}</b>${pct!=null?`<div class="bar"><i style="width:${Math.max(0,Math.min(100,pct))}%;background:${col}"></i></div>`:''}${rows.map(r=>`<div class="r"><span>${r[0]}</span><span>${r[1]}</span></div>`).join('')}</div>`;
let cLayer=null,CSTY=null;
async function gridData(){let d=null;try{d=await J(API+'/api/grid');if(!d.ok)d=null}catch(e){}
 const tx=d&&d.texas,ea=d&&d.east,we=d&&d.west;let h='';let lvl=-1;
 if(tx&&tx.demand&&tx.capacity){const head=(tx.capacity-tx.demand)/tx.capacity*100;const col=head>=20?'#2bff88':head>=10?'#ffae2b':'#ff4a3d';lvl=head>=20?0:head>=10?2:3;
  h+=card('TEXAS (ERCOT) · LIVE',[['Headroom (capacity − demand)',head.toFixed(0)+'%'],['Demand / capacity',Math.round(tx.demand).toLocaleString()+' / '+Math.round(tx.capacity).toLocaleString()+' MW'],['Frequency',tx.freq+' Hz'],['Wind / solar',Math.round(tx.wind).toLocaleString()+' / '+Math.round(tx.solar).toLocaleString()+' MW'],['Updated',esc(tx.updated||'')]],head,col)}
 else h+=card('TEXAS (ERCOT)',[['Status','NO DATA']],null);
 const pw=d&&d.power;if(pw){const on=100-pw.out/pw.tracked*100;lvl=Math.max(lvl,on>=99?0:on>=97?2:3);h=card('US POWER · LIVE',[['Customers with power',on.toFixed(2)+'%'],['Customers out',pw.out.toLocaleString()],['Counties / states affected',pw.counties+' / '+pw.states],['Worst states',(pw.top_states||[]).slice(0,4).map(t=>esc(t.st)+' '+t.out.toLocaleString()+' ('+t.pct+'%)').join(' · ')],['Coverage',(pw.coverage*100).toFixed(0)+'% of customers']],on,on>=99?'#2bff88':on>=97?'#ffae2b':'#ff4a3d')+h}
 const eia=(nm,x)=>{if(!x||!x.demand)return card(nm,[['Status','NO FEED'],['Needs','EIA API key on the server']],null);const rt=x.ratio!=null?x.ratio*100:(x.forecast?x.demand/x.forecast*100:null);return card(nm+' · EIA',[['Demand vs forecast (100% = on plan)',rt!=null?rt.toFixed(0)+'%':'n/a'],['Demand',Math.round(x.demand).toLocaleString()+' MWh'],['Regions',(x.regions||[]).map(r=>esc(r.id)+' '+(r.forecast?(r.demand/r.forecast*100).toFixed(0)+'%':'n/a')).join(' · ')],['Forecast used',x.regions_total?x.regions_used+' of '+x.regions_total+' regions':''],['Period (UTC)',esc(x.period||'')]],rt!=null?Math.max(0,Math.min(100,100-Math.abs(rt-100)*2)):null,'#35e0f0')};
 h+=eia('EASTERN INTERCONNECT',ea)+eia('WESTERN INTERCONNECT',we);
 h+=card('WATER SYSTEMS',[['Status','NO NATIONAL LIVE FEED'],['Boil-water notices','Reported by states and utilities only']],null)+`<div class="gc"><small>Reference: ${link('https://www.epa.gov/ground-water-and-drinking-water','EPA drinking water')} · ${link('https://www.eia.gov/electricity/gridmonitor/','EIA Grid Monitor')}</small></div>`;
 {let t=$('gtotal');if(!t){t=document.createElement('div');t.id='gtotal';t.style.cssText='margin-top:8px;padding:8px 10px;border:1px solid #1d5560;background:rgba(0,40,50,.5);font-size:13px;line-height:1.4';const box=$('gmap').parentNode,col=document.createElement('div');col.style.minWidth='0';box.before(col);col.append(box,t)}
  if(pw&&pw.coverage>0){const WS='WA OR CA NV AZ UT ID MT WY CO NM'.split(' '),AO=['AK','HI'];const g={w:0,e:0,t:0,o:0};(d.states_out||d.counties.map(c=>({st:c.state,out:c.customers_out}))).forEach(c=>{const k=c.st==='TX'?'t':WS.includes(c.st)?'w':AO.includes(c.st)?'o':'e';g[k]+=c.out});
   const f=n=>{const c=Math.round(n/pw.coverage);return Math.round(c*2.5).toLocaleString()+' people <small>('+c.toLocaleString()+' customers)</small>'};const tot=Math.round(pw.out/pw.coverage);
   t.innerHTML=`<b>US POWER OUTAGES, APPROXIMATE PEOPLE WITHOUT POWER</b><div class="r"><span>Western Interconnect</span><span style="color:#ffae2b">${f(g.w)}</span></div><div class="r"><span>Eastern Interconnect</span><span style="color:#ffae2b">${f(g.e)}</span></div><div class="r"><span>Texas Interconnect (ERCOT)</span><span style="color:#ffae2b">${f(g.t)}</span></div>${g.o?`<div class="r"><span>Alaska and Hawaii (separate grids)</span><span>${f(g.o)}</span></div>`:''}<div class="r"><b>US total</b><b style="color:#ffae2b">${f(pw.out)}</b></div><small>Estimate: reported outages (${pw.out.toLocaleString()} customers, ${(pw.coverage*100).toFixed(0)}% of customers tracked) scaled to full coverage, at about 2.5 people per customer. Split is by state, so border areas (for example El Paso, TX, which is on the Western grid) are placed by state.</small>`}else t.textContent='US power outage total: no data right now.'}
 $('gcards').innerHTML=h;setTag('h-gr',lvl,lvl<0?'NO DATA':lvl===0?'GRID NORMAL':'GRID '+LV[lvl]);
 const co=d&&d.counties;const by={};if(co)co.forEach(x=>by[String(x.fips).padStart(5,'0')]=x);
 $('gbanner').style.display=co?'none':'block';$('gbanner').textContent='COUNTY OUTAGE FEED UNAVAILABLE: counties shown for reference only';
 $('gnote').textContent=co?`County power outages: ${co.length} counties with customers out, from the Power Out Map open API (ORNL EAGLE-I and utility feeds, updated about every 5 minutes). Green = no outage or under 1%, amber = 1-10% out, red = 10%+ out. Counties are shaded green only where the utilities report. Coverage is about ${pw?(pw.coverage*100).toFixed(0):'n/a'}% of customers. Water has no national live feed.`:'County outage feed is unavailable right now.';
 if(cLayer)GM.removeLayer(cLayer);
 if(CTY)CSTY=f=>{const x=by[f.id];if(GMODE.m==='water')return{color:'#1d5560',weight:.4,fillColor:'#334',fillOpacity:.2};if(!co)return{color:'#1d5560',weight:.4,fillOpacity:0};const p=x?x.perc_out:0;return{color:'#1d5560',weight:.4,fillColor:p>=10?'#ff4a3d':p>=1?'#ffae2b':'#2bff88',fillOpacity:x?(p>=1?.55:.2):.12}};cLayer=L.geoJSON(CTY,{style:CSTY,onEachFeature:(f,l)=>{const x=by[f.id];l.bindTooltip(f.properties.n+(co?(x?`: ${Math.round(x.customers_out).toLocaleString()} customers out (${(+x.perc_out).toFixed(1)}%)`:': no outages reported'):''))}}).addTo(GM)}
gridInit();setInterval(gridData,300000);
loadNews();setInterval(loadNews,600000);

// ===== power / water mode + boil orders =====
const GMODE={m:'power'};const WL=L.layerGroup();let BOIL=null;
const BC={BOIL:'#3aa0ff',DND:'#c48bff'};
function boilIcon(k){return L.divIcon({className:'',html:`<div class="drop" style="background:${BC[k]}"></div>`,iconSize:[16,16],iconAnchor:[8,8]})}
async function loadBoil(){try{const d=await J(API+'/api/boil');BOIL=d.items||[];const SRC=d.sources||[];WL.clearLayers();
 BOIL.forEach(x=>{L.marker(x.ll,{icon:boilIcon(x.kind),pane:'wpane',title:x.name}).bindPopup(`<b>${esc(x.name)}</b><br>${x.kind==='DND'?'Do not drink / use':'Boil water'} · ${esc(x.st)}${x.county?' · '+esc(x.county)+' Co.':''}<br>Issued: ${esc(x.issued||'n/a')}${x.pop?'<br>Customers/pop: '+esc(x.pop):''}${x.note?'<br>'+esc(x.note):''}<br><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.src)}</a>`).addTo(WL)});
 const by={};BOIL.forEach(x=>by[x.st]=(by[x.st]||0)+1);
 $('boilbox').innerHTML=`<div class="gc"><b>WATER · PUBLISHED NOTICES</b><div class="r"><span><i class="drop sm" style="background:${BC.BOIL}"></i> Boil order</span><span>${BOIL.filter(x=>x.kind!=='DND').length}</span></div><div class="r"><span><i class="drop sm" style="background:${BC.DND}"></i> Do not drink / use</span><span>${BOIL.filter(x=>x.kind==='DND').length}</span></div><div class="r"><span>States reporting</span><span>${SRC.filter(s=>s.ok).map(s=>s.st+' '+s.n).join(' · ')}</span></div><small>Only states that publish a list are included (AK, WA, MS, ME). No notice shown elsewhere does not mean none exist.</small><details><summary>List all</summary><ul class="bl">${BOIL.map(x=>`<li><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a> <small>${esc(x.st)} · ${esc(x.issued||'')} · ${x.kind==='DND'?'DND':'BOIL'}</small></li>`).join('')}</ul></details></div>`}catch(e){$('boilbox').innerHTML='<div class="gc"><b>WATER</b><div class="r"><span>Status</span><span>FEED UNAVAILABLE</span></div></div>'}}
function gmodeApply(){const m=GMODE.m;document.querySelectorAll('#gmode button').forEach(b=>b.classList.toggle('on',b.dataset.m===m));
 GM.createPane('wpane').style.zIndex=600;
 if(m==='power'){GM.removeLayer(WL)}else{WL.addTo(GM)}
 if(cLayer&&CSTY)cLayer.setStyle(CSTY);
 const lg=$('glegend');
 lg.innerHTML=(m!=='water'?'<b>Power:</b> <span class="sw" style="background:#2bff88"></span> on <span class="sw" style="background:#ffae2b"></span> 1-10% out <span class="sw" style="background:#ff4a3d"></span> 10%+ out ':'')+(m!=='power'?' &nbsp;<b>Water:</b> <i class="drop sm" style="background:#3aa0ff"></i> boil order <i class="drop sm" style="background:#c48bff"></i> do not drink':'');
 $('gbanner').style.display=m==='power'?'none':'block';$('gbanner').textContent=m==='water'?'WATER: only states that publish notices are shown (no national live water feed)':'POWER FILLS + WATER DOTS: states publishing boil orders only';
 if(m!=='power'&&!BOIL)loadBoil()}
document.addEventListener('click',e=>{const b=e.target.closest('#gmode button');if(b){GMODE.m=b.dataset.m;gmodeApply()}});
setTimeout(()=>{gmodeApply();loadBoil();setInterval(loadBoil,1800000)},300);

/* Blind Eye: United States. Hand-kept data; check each source before adding. */
const US_ASOF='2027-01-01';
const SC='https://www.supremecourt.gov/opinions/';
const US_CASES=[
['CO','Mar 2026','Speech','Chiles v. Salazar','A Colorado law limited what a Christian counselor could say to minor clients. The Supreme Court ruled 8 to 1 that it regulates speech by viewpoint and sent the case back for stricter review.',SC+'25pdf/24-539_fd9g.pdf'],
['WI','Jun 2025','Religious practice','Catholic Charities Bureau v. Wisconsin','The state denied a Catholic charity a religious tax exemption. The Supreme Court ruled this violated the First Amendment.',SC+'24pdf/24-154_2b82.pdf'],
['CO','Jun 2023','Speech','303 Creative v. Elenis','The Supreme Court ruled Colorado could not force a Christian web designer to create messages she disagrees with.',SC+'22pdf/21-476_c185.pdf'],
['WA','Jun 2022','Speech and prayer','Kennedy v. Bremerton School District','A public school disciplined a football coach over his prayer on the field. The Supreme Court ruled for the coach.',SC+'21pdf/21-418_i425.pdf'],
['MA','May 2022','Speech','Shurtleff v. Boston','Boston refused to fly a Christian group’s flag under a program open to other groups. The Supreme Court ruled this violated free speech.',SC+'21pdf/20-1800_7lho.pdf'],
['PA','Jun 2021','Religious practice','Fulton v. Philadelphia','The city stopped foster referrals to a Catholic agency over its religious beliefs. The Supreme Court ruled against the city.',SC+'20pdf/19-123_g3bi.pdf'],
['CA','Apr 2021','Worship limit','Tandon v. Newsom','The Supreme Court blocked California limits that restricted at-home Bible study and worship.',SC+'20pdf/20a151_4g15.pdf'],
['GA','Mar 2021','Speech','Uzuegbunam v. Preczewski','A public college stopped a student from sharing his Christian faith on campus. The Supreme Court let his damages claim go forward.',SC+'20pdf/19-968_8nj9.pdf'],
['NY','Nov 2020','Worship limit','Roman Catholic Diocese of Brooklyn v. Cuomo','The Supreme Court blocked New York attendance caps on houses of worship (Catholic and Orthodox Jewish applicants).',SC+'20pdf/20a87_4g15.pdf'],
['KS','Apr 2020','Worship limit','First Baptist Church v. Kelly','A federal judge temporarily blocked the 10-person limit on services for two Kansas churches, in Dodge City and Junction City.','https://www.courtlistener.com/opinion/9705750/first-baptist-church-v-kelly/'],
['KY','Apr 2020','Worship limit','On Fire Christian Center v. Fischer','A federal judge temporarily blocked Louisville from stopping a church’s drive-in Easter service.','https://www.courtlistener.com/opinion/9715343/on-fire-christian-center-inc-v-fischer/'],
['CO','Jun 2018','Religious practice','Masterpiece Cakeshop v. Colorado Civil Rights Commission','The Supreme Court ruled a state commission showed hostility to a Christian baker’s religious beliefs.',SC+'17pdf/16-111_j4el.pdf']];
const US_ST='AL Alabama,AK Alaska,AZ Arizona,AR Arkansas,CA California,CO Colorado,CT Connecticut,DE Delaware,DC District of Columbia,FL Florida,GA Georgia,HI Hawaii,ID Idaho,IL Illinois,IN Indiana,IA Iowa,KS Kansas,KY Kentucky,LA Louisiana,ME Maine,MD Maryland,MA Massachusetts,MI Michigan,MN Minnesota,MS Mississippi,MO Missouri,MT Montana,NE Nebraska,NV Nevada,NH New Hampshire,NJ New Jersey,NM New Mexico,NY New York,NC North Carolina,ND North Dakota,OH Ohio,OK Oklahoma,OR Oregon,PA Pennsylvania,RI Rhode Island,SC South Carolina,SD South Dakota,TN Tennessee,TX Texas,UT Utah,VT Vermont,VA Virginia,WA Washington,WV West Virginia,WI Wisconsin,WY Wyoming'.split(',').map(s=>[s.slice(0,2),s.slice(3)]);
/* Pew Research Center: state orders in effect April 24, 2020 */
const US_BAN='AK CA ID IL MN MT NJ NY VT WA'.split(' '),US_FREE='AZ AR CO FL GA MI ND OH PA SC SD TN TX UT WV'.split(' '),US_OTHER='CT KY OR'.split(' ');
/* Religious Liberty in the States 2026, Table 1 (percent of legal safeguards) */
const US_RLS={AR:89.2,TN:85,FL:76.9,MT:71.3,IL:70.4,MS:66.7,OH:66.3,ID:64.2,SC:62.9,WA:60,UT:59,AZ:56.7,PA:55.8,MD:50.6,OK:50.2,ND:50,HI:46.7,DE:45.4,TX:42.7,KY:42.5,LA:42.5,KS:42.3,GA:39.8,MN:39.8,ME:39.6,AL:39.4,RI:39.4,IN:39.2,MO:37.9,NH:37.5,IA:36.7,NM:36.7,CT:36.5,VA:36.5,NJ:36.3,SD:35.8,NV:35.2,MA:34.8,OR:34.2,WI:34,CO:33.3,NC:33.1,AK:32.5,NE:31.5,WY:30.8,CA:30.2,WV:30,MI:27.1,VT:26.7,NY:26.5};
const usN=c=>US_CASES.filter(x=>x[0]===c).length;
const usLim=c=>US_BAN.includes(c)?['Services prohibited','#ff4a3d']:US_OTHER.includes(c)?['Limited in other ways','#ffae2b']:US_FREE.includes(c)?['Exempt from limits','#1f8f5a']:['Limited to 10 or fewer','#d9d06a'];
const USV={
 cases:{t:'Government cases',f:c=>{const n=usN(c);return n>=3?['3 or more listed cases','#ff4a3d']:n?[n+' listed case'+(n>1?'s':''),'#ffae2b']:['No case listed yet','#33454a']},leg:[['#ff4a3d','3 or more cases'],['#ffae2b','1 or 2 cases'],['#33454a','None listed yet (not proof of no restrictions)']],n:'Court rulings on government limits on Christians’ speech, worship or practice. A hand-picked starting list, not a full count. Bigger or more litigious states can show more.',src:['Each case links its ruling below','']},
 lock:{t:'2020 worship limits',f:usLim,leg:[['#ff4a3d','Prohibited'],['#d9d06a','10 people or fewer'],['#ffae2b','Other limits'],['#1f8f5a','Exempt']],n:'State orders on April 24, 2020 only. They applied to all faiths, changed quickly (Montana reopened April 26), and houses of worship could open in all 50 states by July 2020.',src:['Pew Research Center','https://www.pewresearch.org/short-reads/2020/04/27/most-states-have-religious-exemptions-to-covid-19-social-distancing-rules/']},
 law:{t:'Legal protection score',f:c=>{const v=US_RLS[c];return v==null?['Not scored','#33454a']:[v+'% of safeguards',v>=60?'#1f8f5a':v>=45?'#d9d06a':v>=35?'#ffae2b':'#ff4a3d']},leg:[['#1f8f5a','60% and up'],['#d9d06a','45 to 59%'],['#ffae2b','35 to 44%'],['#ff4a3d','Under 35%']],n:'Measures protections written into state law, for all faiths. It does not measure censorship. Published by a center of First Liberty, a legal advocacy group.',src:['Religious Liberty in the States 2026','https://religiouslibertyinthestates.com/']}};
const US={v:'cases',st:null,geo:null};
function usPath(g,code){const polys=g.type==='Polygon'?[g.coordinates]:g.coordinates;
 const p=([x,y])=>{if(code==='AK'){if(x>0)x-=360;return[(x+180)*3.4+5,(72-y)*7+318]}if(code==='HI')return[(x+161)*14+250,(23-y)*16+415];return[(x+125)*15.5+10,(50-y)*19.5+10]};
 return polys.map(poly=>poly.map(r=>'M'+r.map(c=>p(c).map(n=>n.toFixed(1)).join(',')).join('L')+'Z').join('')).join('')}
function usDraw(){const V=USV[US.v],name=Object.fromEntries(US_ST);
 $('us-tabs').innerHTML=Object.entries(USV).map(([k,v])=>`<button type="button" data-v="${k}" aria-pressed="${k===US.v}" style="padding:7px 12px;margin:0 6px 6px 0;cursor:pointer;border:1px solid #2bff88;background:${k===US.v?'#2bff88':'transparent'};color:${k===US.v?'#04120a':'#2bff88'};font:inherit">${v.t}</button>`).join('');
 $('us-note').innerHTML=esc(V.n)+' '+(V.src[1]?link(V.src[1],V.src[0]):esc(V.src[0]))+'.';
 $('us-leg').innerHTML=V.leg.map(l=>`<span style="display:inline-block;margin-right:12px"><i style="display:inline-block;width:11px;height:11px;background:${l[0]};margin-right:4px"></i>${l[1]}</span>`).join('');
 if(US.geo){$('us-map').innerHTML=`<svg viewBox="0 0 920 500" style="width:100%;height:auto;display:block" role="img" aria-label="United States map: ${V.t}">`+US.geo.map(s=>`<path data-s="${s.c}" d="${s.d}" fill="${V.f(s.c)[1]}" stroke="${s.c===US.st?'#fff':'#06100c'}" stroke-width="${s.c===US.st?3:1}" style="cursor:pointer"><title>${name[s.c]}: ${V.f(s.c)[0]}</title></path>`).join('')+'</svg>'}
 $('us-pick').value=US.st||'';
 const c=US.st;$('us-info').innerHTML=c?`<b>${name[c]}</b><br>Listed government cases: ${usN(c)}<br>April 2020 worship rule: ${usLim(c)[0]}<br>2026 legal protection score: ${US_RLS[c]==null?'not scored':US_RLS[c]+'%'}`:'Tap a state, or choose one from the list, to see all three measures.';
 const list=US_CASES.filter(x=>!c||x[0]===c);
 $('us-h').innerHTML=c?`Cases: ${name[c]} <a href="#" data-all style="font-size:13px;color:#2bff88">Show all states</a>`:'Cases: all states, newest first';
 $('us-cases').innerHTML=list.map(x=>`<li><div class="t"><span class="vt VERIFIED">COURT RULING</span><b>${esc(name[x[0]])}: ${esc(x[3])}</b> <small>${x[1]} · ${x[2]}</small></div><div>${esc(x[4])}</div><div class="src">${link(x[5],'Read the ruling')}</div></li>`).join('')||'<li class="empty">No case listed for this state yet. This does not mean there have been none.</li>'}
function usInit(){const h=[...$('v-blind').querySelectorAll('h3')].find(e=>e.textContent==='By country');if(!h||$('us-sec'))return;
 h.insertAdjacentHTML('beforebegin',`<div id="us-sec"><style>#us-sec a{color:#2bff88}</style><h3>United States: government limits on Christians</h3><div id="us-tabs"></div><div class="note" id="us-note"></div><div class="cmgrid"><div><div id="us-map"><div class="note">Loading map...</div></div><div class="note" id="us-leg"></div><select id="us-pick" aria-label="Choose a state" style="max-width:100%;padding:6px;background:#06100c;color:#cfe;border:1px solid #33454a"><option value="">Choose a state</option>${US_ST.map(s=>`<option value="${s[0]}">${s[1]}</option>`).join('')}</select><div class="note" id="us-info"></div></div><div><h3 id="us-h"></h3><ul class="feed nl" id="us-cases" style="max-height:420px;overflow:auto"></ul></div></div><h3>Hostility against U.S. churches, by year</h3><div id="us-trend"></div><div class="note">Family Research Council, an advocacy group, counts incidents found in public reports: mostly vandalism, plus arson, gun incidents and bomb threats. These are not government actions. 2024 was lower than 2023. ${link('https://www.foxnews.com/us/attacks-us-churches-have-risen-significantly-since-2021-report-finds','Yearly figures as reported')}. Cases last reviewed ${US_ASOF}.</div></div>`);
 $('v-blind').querySelector('.vh').insertAdjacentHTML('afterend','<div class="note"><a href="#" data-us style="color:#2bff88">Jump to the United States map and tracker ↓</a></div>');
 hbars('us-trend',[['2018',50],['2019',83],['2020',55],['2021',98],['2022',198],['2023',485],['2024',415]],485);
 $('v-blind').addEventListener('click',e=>{const t=e.target;if(t.closest('[data-us]')){e.preventDefault();$('us-sec').scrollIntoView({behavior:'smooth'})}const b=t.closest('[data-v]');if(b){US.v=b.dataset.v;usDraw()}const s=t.closest('[data-s]');if(s){US.st=s.dataset.s;usDraw()}if(t.closest('[data-all]')){e.preventDefault();US.st=null;usDraw()}});
 $('us-pick').addEventListener('change',e=>{US.st=e.target.value||null;usDraw()});
 usDraw();
 fetch('us-states.json').then(r=>r.json()).then(g=>{const code=Object.fromEntries(US_ST.map(s=>[s[1],s[0]]));US.geo=g.features.filter(f=>code[f.properties.name]).map(f=>({c:code[f.properties.name],d:usPath(f.geometry,code[f.properties.name])}));usDraw()}).catch(()=>{$('us-map').innerHTML='<div class="note" style="color:#ffae2b">NO DATA. The map file did not load. Use the state list below.</div>'})}
