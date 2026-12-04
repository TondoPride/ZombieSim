'use strict';
/* =====================================================================
   OUTBREAK.SIM — interface, saves, replay, negotiation, input, loop
   ===================================================================== */
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let curTab='ov',rSort={k:'status',d:1},paused=false,spd=1,personDirty=true,demo=true,lastAuto=0,offerCur=null,offerT=0,negoTarget=null;

/* ---------------- messages ---------------- */
function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('show');clearTimeout(toast.h);toast.h=setTimeout(()=>t.classList.remove('show'),3800)}
V.toast=toast;
const bannerQ=[];let bannerT=0;
V.banner=(h,p)=>{if(demo)return;bannerQ.push([h,p]);if(bannerQ.length>2)bannerQ.shift()};
function bannerTick(dt){if(bannerT>0){bannerT-=dt;if(bannerT<=0)$('#banner').classList.remove('show');return}if(bannerQ.length){const[h,p]=bannerQ.shift();$('#banner h2').textContent=h;$('#banner p').textContent=p||'';$('#banner').classList.add('show');bannerT=3.4}}
let hudMessage='';hudMsg=m=>{hudMessage=m;renderHud()};
const meter=(v,c)=>'<div class="meter"><i style="width:'+clamp(v,0,100).toFixed(0)+'%;background:'+c+'"></i></div>';
const mbar=(v,c)=>'<span class="minibar"><i style="width:'+clamp(v,0,100).toFixed(0)+'%;background:'+c+'"></i></span>';
function renderHud(){const h=$('#hud');if(!ctrl||RP.on){h.classList.remove('show');return}const a=ctrl;h.classList.add('show');const v=a.veh;
  h.innerHTML='<div class="row"><h3>'+esc(a.name)+'</h3><span class="muted">'+esc(a.job)+'</span></div>'+
  '<div class="row"><span>Health</span><span>'+Math.round(a.hp)+'/'+a.maxHp+'</span></div>'+meter(a.hp/a.maxHp*100,a.inf?'#e0609a':'#e5484d')+
  '<div class="row"><span>Stamina</span><span>'+Math.round(a.stamina)+'</span></div>'+meter(a.stamina,'#5cc8e8')+
  '<div class="row"><span>Hunger</span><span>'+Math.round(a.hunger)+'</span></div>'+meter(a.hunger,'#e2a54a')+
  (v?'<div class="row"><span>'+esc(VT[v.type].n)+' · '+Math.round(Math.abs(v.spd)*7.2)+' km/h</span><span>Condition '+Math.round(v.cond)+'%</span></div><div class="row"><span>Fuel</span><span>'+Math.round(v.fuel)+'/'+VT[v.type].tank+'</span></div>'+meter(v.fuel/VT[v.type].tank*100,'#ffb35a'):'')+
  '<div class="row"><span>'+(a.gun?esc(a.gun.n)+' · '+a.inv.ammo+' rds':'No gun')+'</span><span>'+(a.mel?esc(a.mel.n):'Fists')+'</span></div>'+
  '<div class="row muted"><span>Food '+a.inv.food+' · Meds '+a.inv.meds+' · Mats '+a.inv.mats+' · Fuel '+Math.round(a.inv.fuel)+'</span><span>'+(a.group?a.group.members.length+' in group':'Alone')+'</span></div>'+
  (a.inf&&a.bittenKnown?'<div style="color:#e0609a">Infected.</div>':'')+
  '<div class="msg">'+esc(hudMessage)+'</div><div class="muted keyhint" style="font-size:12px">'+(v?'W/S drive · A/D steer · Space horn · U refuel · X get out':'X vehicle · E search · F farm · N negotiate · B barricade · C/V craft · U siphon · Q eat · H heal · G give · R recruit · T base · Y follow · Esc release')+'</div>'}

/* ---------------- status, top bar, overview ---------------- */
function statusOf(a){if(a.kind==='z')return['Zombie','#9ccc3c'];if(a.kind==='d')return a.destroyed?['Destroyed','#77736b']:a.riseT>0?['Dead, will rise','#8e6f7d']:['Dead','#77736b'];
  if(a.inf===2)return['Symptomatic','#e0609a'];if(a.inf&&reveal)return['Infected (hidden)','#e0609a'];return a.aware?['Survivor','#5cc8e8']:['Unaware','#d8d2c2']}
function renderTop(){
  let c,t=simT,wk=weather.k;
  if(RP.on){const f=REC.frames[frameAt(RP.t)];if(f){c={h:f.c[0],i:f.c[1],z:f.c[2],d:f.c[3],u:'–'};t=RP.t;wk=f.w}}
  if(!c)c=counts();
  $('#clock').textContent='Day '+(Math.floor((startMin+t*MPS)/1440)+1)+' · '+stampAt(t).split(' ')[1];
  $('#wx').textContent=WX[wk]||'';
  const hum=c.h+c.i,gA=groups.filter(g=>g.alive).length;let ph='Silent spread';
  if(RP.on)ph='Replay';else if(ended)ph=hum?'Outbreak contained':'Humanity has fallen';else if(awareTotal>0){if(c.z>hum*2)ph='Collapse';else if(c.a<hum*.6)ph='Outbreak';else if(day()>=3&&gA)ph='Survival';else ph='Panic'}
  $('#phase').textContent=ph;$('#phase').classList.toggle('rp',RP.on);
  const chs=[['#5cc8e8','Alive',hum],['#e0609a','Infected',reveal?c.i:'?'],['#9ccc3c','Zombies',c.z],['#77736b','Dead',c.d]];
  $('#chips').innerHTML=chs.map(x=>'<span class="chip"><i class="dot" style="background:'+x[0]+'"></i>'+x[1]+' <b>'+x[2]+'</b></span>').join('');
  $('#bigCounts').innerHTML=[['Alive',hum,'#5cc8e8'],['Unaware',c.u,'#d8d2c2'],['Zombies',c.z,'#9ccc3c'],['Dead',c.d,'#77736b']].map(x=>'<div><b style="color:'+x[2]+'">'+x[1]+'</b><small>'+x[0]+'</small></div>').join('');
}
function renderChart(){const cvs=$('#chart');const r=cvs.getBoundingClientRect();if(!r.width)return;const d2=Math.min(2,devicePixelRatio||1);cvs.width=r.width*d2;cvs.height=r.height*d2;const c=cvs.getContext('2d');c.scale(d2,d2);
  const w=r.width,h=r.height,pl=34,pr=8,pt=10,pb=20;
  const data=timeline;if(data.length<2){c.fillStyle='#98a29a';c.font='13px Barlow';c.fillText('Collecting data…',pl,h/2);return}
  const max=Math.max(10,...data.map(d=>Math.max(d.h+d.i,d.z,d.d)));const T0=data[0].st,T1=data[data.length-1].st||1;const tx=t=>pl+(w-pl-pr)*(t-T0)/((T1-T0)||1),ty=v=>pt+(h-pt-pb)*(1-v/max);
  c.strokeStyle='#28352f';c.fillStyle='#98a29a';c.font='11px Barlow';c.lineWidth=1;
  for(let k=0;k<=4;k++){const v=Math.round(max*k/4),y=ty(v);c.beginPath();c.moveTo(pl,y);c.lineTo(w-pr,y);c.stroke();c.textAlign='right';c.fillText(v,pl-4,y+3)}
  c.textAlign='left';c.fillText(data[0].stamp,pl,h-5);c.textAlign='right';c.fillText(data[data.length-1].stamp,w-pr,h-5);
  const line=(f,col,dash)=>{c.strokeStyle=col;c.lineWidth=2;c.setLineDash(dash||[]);c.beginPath();data.forEach((d,i)=>{const x=tx(d.st),y=ty(f(d));i?c.lineTo(x,y):c.moveTo(x,y)});c.stroke();c.setLineDash([])};
  line(d=>d.d,'#77736b');if(reveal)line(d=>d.i,'#e0609a',[4,3]);line(d=>d.z,'#9ccc3c');line(d=>d.h+d.i,'#5cc8e8');
  if(RP.on){const x=tx(RP.t);c.strokeStyle='#ffd28a';c.lineWidth=1.5;c.beginPath();c.moveTo(x,pt);c.lineTo(x,h-pb);c.stroke()}
}
function renderOverview(){
  const gA=groups.filter(g=>g.alive),va=vehicles.filter(v=>!v.wrecked);
  $('#worldKv').innerHTML=[['Survivor groups',gA.length],['Alliances',(()=>{let n=0;for(const g of gA)for(const[k,v]of g.dip)if(v>=.5&&groups[k]&&groups[k].alive&&k>g.id)n++;return n})()],['Trades made',groups.reduce((s,g)=>s+g.stats.trades,0)/2+GS.trades|0],['Raids launched',GS.raids],['Working vehicles',va.length+' of '+vehicles.length],['Vehicles in use',vehicles.filter(v=>v.group&&!v.wrecked).length],['Food harvested',GS.harvested],['Peak zombies',peakZ]].map(x=>'<div><span>'+x[0]+'</span>'+x[1]+'</div>').join('');
  const top=agents.filter(a=>a.stats.zk>0).sort((a,b)=>b.stats.zk-a.stats.zk).slice(0,6);
  $('#topKills').innerHTML=top.length?'<table><tbody>'+top.map(a=>'<tr data-id="'+a.id+'"><td>'+esc(a.name)+'</td><td class="muted">'+esc(a.job)+'</td><td>'+statusOf(a)[0]+'</td><td class="n"><b>'+a.stats.zk+'</b></td></tr>').join('')+'</tbody></table>':'<div class="muted">No zombies destroyed yet.</div>'}
const feedHTML=list=>list.map(e=>'<li><time>'+e.t+'</time><span class="'+e.cls+'">'+esc(e.text)+'</span></li>').join('');
function renderFeed(){const list=RP.on?events.filter(e=>e.st<=RP.t):events;$('#miniFeed').innerHTML=feedHTML(list.slice(0,8));if(curTab==='ev')$('#feed').innerHTML=feedHTML(list.slice(0,300))}

/* ---------------- groups tab ---------------- */
function renderGroupsTab(){
  const gs=groups.filter(g=>g.alive).sort((a,b)=>b.members.length-a.members.length);
  let h='<h3 class="sec" style="margin-top:0">Survivor groups</h3>';
  h+=gs.length?gs.slice(0,30).map(g=>{const rels=[...g.dip].filter(([k])=>groups[k]&&groups[k].alive).sort((p,q)=>Math.abs(q[1])-Math.abs(p[1])).slice(0,5);
    const v=g.veh;const s=supplies(g);
    return'<div class="gcard" style="border-left-color:'+g.color+'"><h3><span>'+esc(g.name)+(playerSide(g)?' (you)':'')+'</span><span class="muted" style="font-size:15px">'+g.members.length+' people</span></h3>'+
    '<div class="meta">Led by '+esc(g.leader.name)+' · '+(g.shelter?'based at '+esc(g.shelter.name):'roaming')+' · strength '+strength(g).toFixed(1)+'</div>'+
    '<div class="meta">Stash '+g.stash+' food · '+s.ammo+' ammo · '+s.meds+' meds · '+Math.round(s.fuel)+' fuel · '+g.stats.trades+' trades'+(g.stats.raids?' · '+g.stats.raids+' raids':'')+'</div>'+
    (v?'<div class="meta">'+esc(VT[v.type].n)+' · fuel '+mbar(v.fuel/VT[v.type].tank*100,'#ffb35a')+' · condition '+Math.round(v.cond)+'%</div>':'')+
    (rels.length?'<div class="rels">'+rels.map(([k,val])=>'<span class="rel '+dipState(val)+'">'+esc(groups[k].name.replace("'s group",""))+': '+dipState(val)+'</span>').join('')+'</div>':'')+
    '<div style="margin-top:6px"><button data-gl="'+g.leader.id+'">Find on map</button></div></div>'}).join(''):'<div class="muted">No groups yet. People band together once they know what is happening.</div>';
  h+='<h3 class="sec">Vehicles</h3><table><thead><tr><th>Vehicle</th><th>Status</th><th>Fuel</th><th class="n">Cond.</th></tr></thead><tbody>'+
    vehicles.slice().sort((a,b)=>(a.wrecked-b.wrecked)||(b.driver?1:0)-(a.driver?1:0)||((b.group?1:0)-(a.group?1:0))).slice(0,60).map(v=>'<tr data-v="'+v.id+'"><td><i class="dot" style="background:'+v.col+'"></i> '+esc(VT[v.type].n)+'</td><td>'+(v.wrecked?'Wrecked':v.driver?'Driven by '+esc(v.driver.first):v.alarmT>0?'Alarm blaring':v.group?esc(v.group.name):'Parked')+'</td><td>'+mbar(v.fuel/VT[v.type].tank*100,'#ffb35a')+'</td><td class="n">'+Math.round(v.cond)+'%</td></tr>').join('')+'</tbody></table>';
  h+='<h3 class="sec">Fields</h3><table><thead><tr><th>Field</th><th>Crop</th><th>Growth</th><th>Tended by</th></tr></thead><tbody>'+
    fields.map(f=>'<tr data-f="'+f.id+'"><td>'+esc(f.name)+'</td><td>'+(f.crop?CROPS[f.crop].n:'<span class="muted">Fallow</span>')+'</td><td>'+(f.crop?(f.g>=1?'<b style="color:#e8d27a">Ready</b>':mbar(f.g*100,'#7fb04a')):'')+'</td><td>'+(f.owner&&f.owner.alive?esc(f.owner.name):'<span class="muted">Nobody</span>')+'</td></tr>').join('')+'</tbody></table>';
  $('#p-gr').innerHTML=h;
}

/* ---------------- roster & person ---------------- */
const COLS=[['name','Name'],['age','Age',1],['job','Job'],['status','Status'],['hp','HP',1],['trust','Trust',1],['fitness','Fit',1],['firearms','Gun',1],['melee','Melee',1],['crafting','Craft',1],['farming','Farm',1],['survival','Surv',1],['firstAid','Aid',1],['zk','Kills',1],['group','Group']];
function rVal(a,k){switch(k){case'status':return statusOf(a)[0];case'hp':return a.kind==='h'?Math.round(a.hp):0;case'zk':return a.stats.zk;case'group':return a.group?a.group.name:'';default:return typeof a[k]==='number'&&k!=='age'?Math.round(a[k]*100):a[k]}}
function renderRoster(){
  const q=$('#rSearch').value.toLowerCase(),f=$('#rFilter').value;
  let list=agents.filter(a=>{if(q&&!(a.name.toLowerCase().includes(q)||a.job.toLowerCase().includes(q)))return false;
    switch(f){case'alive':return a.kind==='h';case'aware':return a.kind==='h'&&a.aware;case'inf':return a.kind==='h'&&a.inf&&(reveal||a.inf===2);case'z':return a.kind==='z';case'dead':return a.kind==='d';case'grp':return!!a.group}return true});
  const RK={'Survivor':0,'Unaware':1,'Infected (hidden)':2,'Symptomatic':3,'Zombie':4,'Dead, will rise':5,'Dead':6,'Destroyed':7};const sv=(a,k)=>k==='status'?RK[statusOf(a)[0]]:rVal(a,k);
  const{k,d}=rSort;list.sort((x,y)=>{const a=sv(x,k),b=sv(y,k);return(a>b?1:a<b?-1:0)*d});
  $('#rCount').textContent=list.length+' people';
  $('#roster thead').innerHTML='<tr>'+COLS.map(c=>'<th data-k="'+c[0]+'" class="'+(c[2]?'n':'')+'">'+c[1]+(k===c[0]?(d>0?' ▲':' ▼'):'')+'</th>').join('')+'</tr>';
  $('#roster tbody').innerHTML=list.slice(0,600).map(a=>{const s=statusOf(a);return'<tr data-id="'+a.id+'" class="'+(a===sel?'selrow':'')+'">'+COLS.map(c=>{const v=rVal(a,c[0]);if(c[0]==='status')return'<td><i class="dot" style="background:'+s[1]+'"></i> '+s[0]+'</td>';if(c[0]==='group')return'<td>'+(a.group?'<i class="dot" style="background:'+a.group.color+'"></i> '+esc(v):'')+'</td>';return'<td class="'+(c[2]?'n':'')+'">'+esc(v)+'</td>'}).join('')+'</tr>'}).join('');
}
function renderPerson(){const p=$('#p-pe');const a=sel;if(!a){p.innerHTML='<div class="empty">Click a person on the map or in the roster to open their file.</div>';return}
  const s=statusOf(a),st=a.stats,acc=st.shots?Math.round(st.hits/st.shots*100)+'%':'–';
  const rels=[...a.rel.entries()].map(([id,v])=>[agents[id],v]).filter(x=>x[0]).sort((x,y)=>Math.abs(y[1])-Math.abs(x[1])).slice(0,6);
  const canNego=ctrl&&a!==ctrl&&a.kind==='h'&&!(a.group&&a.group===ctrl.group)&&dist(a,ctrl)<8;
  p.innerHTML='<div class="ph"><h2>'+esc(a.name)+'</h2><div class="muted">'+a.age+' · '+esc(a.job)+' · lives in '+esc(buildings[a.home].name)+'</div><span class="status" style="background:'+s[1]+'22;color:'+s[1]+'">'+s[0]+'</span></div>'+
  '<div class="pbtns">'+(a.kind==='h'&&!RP.on?(a===ctrl?'<button id="pRel">Release control</button>':'<button id="pCtl" class="on">Take control</button>'):'')+(canNego?'<button id="pNego">Negotiate</button>':'')+'<button id="pFol" class="'+(follow?'on':'')+'">'+(follow?'Following':'Follow on map')+'</button><button id="pBack">Back to roster</button></div>'+
  (a.kind==='h'?'<div class="muted" style="margin-bottom:6px">'+esc(a.veh?(a.veh.driver===a?'Driving a ':'Riding in a ')+VT[a.veh.type].n.toLowerCase():(a.state||''))+'</div>':'')+
  (a.kind==='h'?'<h3 class="sec">Condition</h3><div class="pgrid">'+[['Health',a.hp/a.maxHp*100,a.inf?'#e0609a':'#e5484d',Math.round(a.hp)],['Hunger',a.hunger,'#e2a54a',Math.round(a.hunger)],['Stamina',a.stamina,'#5cc8e8',Math.round(a.stamina)],['Fear',a.fear,'#c77dff',Math.round(a.fear)]].map(x=>'<span>'+x[0]+'</span>'+meter(x[1],x[2])+'<span class="v">'+x[3]+'</span>').join('')+'</div>':'')+
  '<h3 class="sec">Skills and traits</h3><div class="pgrid">'+SKILLS.map(([k,l])=>'<span>'+l+'</span>'+meter(a[k]*100,'#8fb3a6')+'<span class="v">'+Math.round(a[k]*100)+'</span>').join('')+'</div>'+
  '<h3 class="sec">Gear</h3><div class="kv"><div><span>Firearm</span>'+(a.gun?esc(a.gun.n):'None')+'</div><div><span>Melee</span>'+(a.mel?esc(a.mel.n):'Fists')+'</div><div><span>Ammo</span>'+a.inv.ammo+'</div><div><span>Food</span>'+a.inv.food+'</div><div><span>Medkits</span>'+a.inv.meds+'</div><div><span>Materials</span>'+a.inv.mats+'</div><div><span>Fuel cans</span>'+Math.round(a.inv.fuel)+'</div></div>'+
  '<h3 class="sec">Record</h3><div class="kv"><div><span>Zombies destroyed</span>'+st.zk+'</div><div><span>People killed</span>'+st.hk+'</div><div><span>Shots / accuracy</span>'+st.shots+' / '+acc+'</div><div><span>Times bitten</span>'+st.bitten+'</div><div><span>Infected others</span>'+st.spread+'</div><div><span>Items scavenged</span>'+st.looted+'</div><div><span>Things crafted</span>'+st.crafted+'</div><div><span>Food harvested</span>'+st.harvest+'</div><div><span>Wounds treated</span>'+st.healed+'</div><div><span>Trades</span>'+st.trades+'</div><div><span>Walked</span>'+Math.round(st.dist*2)+' m</div><div><span>Driven</span>'+(st.driven*2/1000).toFixed(1)+' km</div><div><span>Aware since</span>'+(a.awareAt||'–')+'</div><div><span>Group</span>'+(a.group?esc(a.group.name)+(a.group.leader===a?' (leader)':''):'None')+'</div>'+(a.diedAt?'<div style="grid-column:1/-1"><span>Died</span>'+a.diedAt+'</div><div style="grid-column:1/-1;display:block"><span>Cause: </span>'+esc(a.cause)+'</div>':'')+'</div>'+
  (rels.length?'<h3 class="sec">Relationships</h3><table><tbody>'+rels.map(([o,v])=>'<tr data-id="'+o.id+'"><td>'+esc(o.name)+'</td><td class="muted">'+(o.house===a.house?'Family':o.group&&o.group===a.group?'Group':'')+'</td><td>'+statusOf(o)[0]+'</td><td class="n" style="color:'+(v>0?'#5cc8e8':'#ff8a85')+'">'+(v>0?'+':'')+Math.round(v*100)+'</td></tr>').join('')+'</tbody></table>':'')+
  '<h3 class="sec">Personal log</h3><ul class="feed">'+(a.log.length?feedHTML(a.log):'<li><span class="muted">Nothing notable yet.</span></li>')+'</ul>';
  const b1=$('#pCtl');if(b1)b1.onclick=()=>takeControl(a);const b2=$('#pRel');if(b2)b2.onclick=()=>{ctrl=null;renderHud();personDirty=true};
  const b3=$('#pNego');if(b3)b3.onclick=()=>openNego(a);
  $('#pFol').onclick=()=>{follow=!follow;personDirty=true};$('#pBack').onclick=()=>setTab('ro');personDirty=false}
function setTab(t){curTab=t;$$('#tabs button').forEach(b=>b.classList.toggle('on',b.dataset.t===t));$$('.pane').forEach(p=>p.classList.toggle('on',p.id==='p-'+t));if(t==='ro')renderRoster();if(t==='pe')renderPerson();if(t==='ev')renderFeed();if(t==='gr')renderGroupsTab();if(t==='ov')chartDirty=true}
function selectAgent(a,center){sel=a;personDirty=true;if(center&&a){cam.x=(a.dX??a.x)*TILE;cam.y=(a.dY??a.y)*TILE;cam.z=Math.max(cam.z,3.2)}}
function takeControl(a){if(!a||a.kind!=='h'||RP.on)return;ctrl=a;a.busy=false;a.act={t:'idle'};a.path=null;a.trip=null;a.raid=null;if(a.veh&&a.veh.driver!==a)exitVeh(a);if(!a.aware)becomeAware(a,'you took control');sel=a;personDirty=true;renderHud();cam.z=Math.max(cam.z,3.5);toast('You are now '+a.name+'. WASD to move, click to shoot, X for vehicles, N to negotiate, Esc to release.')}

/* ---------------- negotiation ---------------- */
function openNego(t){if(!ctrl||!t||t.kind!=='h')return;negoTarget=t;paused=true;syncPause();$('#negoM').classList.add('show');renderNego('')}
function renderNego(result){
  const t=negoTarget,me=ctrl;if(!t||!me){$('#negoM').classList.remove('show');return}
  const gb=t.group,ga=me.group;const v=gb&&ga?dipGet(ga,gb):rel(t,me);
  const sa=ga?strength(ga):1+me.melee+(me.gun?1.5:0),sb=gb?strength(gb):1+t.melee+(t.gun?1.5:0);
  const theirs=gb?supplies(gb):{...t.inv};const n=gb?needOf(gb):{};
  const it=(id,sel_)=>'<select id="'+id+'">'+ITEMS.map(k=>'<option'+(k===sel_?' selected':'')+'>'+k+'</option>').join('')+'</select>';
  const card=$('#negoCard');
  card.innerHTML='<h2 style="font-size:32px">Talk to '+esc(gb?gb.name:t.name)+'</h2><p class="lead">'+esc(t.name)+' ('+esc(t.job)+') speaks for '+(gb?gb.members.length+' people led by '+esc(gb.leader.name):'themself')+'. They feel <b>'+dipState(v).toLowerCase()+'</b> toward you.'+(gb&&Object.entries(n).some(x=>x[1])?' They look short on '+Object.entries(n).filter(x=>x[1]).map(x=>x[0]).join(', ')+'.':'')+'</p>'+
  '<div class="vs"><div class="side2"><b>You</b><br>Strength '+sa.toFixed(1)+'<br><span class="muted">'+(ga?ga.members.length+' in your group':'Alone')+'</span></div><b>vs</b><div class="side2"><b>Them</b><br>Strength '+sb.toFixed(1)+'<br><span class="muted">Food '+theirs.food+' · Ammo '+theirs.ammo+' · Meds '+theirs.meds+' · Fuel '+Math.round(theirs.fuel)+'</span></div></div>'+
  '<div class="opt"><div><h3>Trade</h3><div class="trade">Give <input type="number" id="nQg" min="1" value="4"> '+it('nGive','food')+' for <input type="number" id="nQw" min="1" value="8"> '+it('nWant','ammo')+'</div></div><span class="odds" id="oTrade"></span><button data-deal="trade">Propose</button></div>'+
  (gb&&ga?'<div class="opt"><div><h3>Propose an alliance</h3><p>Allies trade more and never raid each other.</p></div><span class="odds">'+pct(dealOdds(t,'alliance'))+'</span><button data-deal="alliance">Propose</button></div>':'')+
  '<div class="opt"><div><h3>Invite them to join you</h3><p>'+(gb?'Their whole group comes under your lead.':'They become your follower.')+'</p></div><span class="odds">'+pct(dealOdds(t,'invite'))+'</span><button data-deal="invite">Ask</button></div>'+
  (gb?'<div class="opt"><div><h3>Ask to join them</h3><p>You become a member of '+esc(gb.name)+'.</p></div><span class="odds">'+pct(dealOdds(t,'join'))+'</span><button data-deal="join">Ask</button></div>':'')+
  '<div class="opt"><div><h3>Demand supplies</h3><p>Threaten them for food. If they refuse, they fight.</p></div><span class="odds">'+pct(dealOdds(t,'demand'))+'</span><button data-deal="demand">Threaten</button></div>'+
  '<div class="res" id="nRes">'+esc(result)+'</div><div class="go"><button class="primary" id="nClose">Walk away</button></div>';
  const upd=()=>{$('#oTrade').textContent=pct(dealOdds(t,'trade',tp()))};
  ['nQg','nQw','nGive','nWant'].forEach(id=>$('#'+id).addEventListener('input',upd));upd();
  $$('#negoCard [data-deal]').forEach(b=>b.onclick=()=>{const k=b.dataset.deal;const msg=playerDeal(t,k,k==='trade'?tp():null);renderNego(msg);personDirty=true;if(k==='demand'&&/attack/.test(msg)||/joined/.test(msg))setTimeout(closeNego,900)});
  $('#nClose').onclick=closeNego;
}
const tp=()=>({give:$('#nGive').value,qg:Math.max(1,+$('#nQg').value||1),want:$('#nWant').value,qw:Math.max(1,+$('#nQw').value||1)});
const pct=v=>Math.round(v*100)+'%';
function closeNego(){$('#negoM').classList.remove('show');negoTarget=null;paused=false;syncPause()}
V.offer=o=>{if(offerCur||!ctrl)return;offerCur=o;offerT=20;const el=$('#offer');
  el.innerHTML='<div class="who">'+esc(o.g.name)+'</div><div class="muted" style="font-size:13px">'+esc(o.rep.name)+' calls out to you</div><div class="q">“'+esc(o.text)+'”</div><div class="row"><button class="primary" id="ofYes">'+(o.kind==='demand'?'Hand it over':'Accept')+'</button><button id="ofNo">'+(o.kind==='demand'?'Refuse':'Decline')+'</button></div><div class="t" id="ofT" style="width:100%"></div>';
  el.classList.add('show');$('#ofYes').onclick=()=>closeOffer(true);$('#ofNo').onclick=()=>closeOffer(false)};
function closeOffer(acc){if(!offerCur)return;const msg=resolveOffer(offerCur,acc);offerCur=null;$('#offer').classList.remove('show');if(msg)toast(msg);personDirty=true}

/* ---------------- CSV ---------------- */
function csvRoster(){const head=['id','name','age','job','status','health','trust','fitness','firearms','melee','crafting','farming','survival','first_aid','bravery','zombie_kills','human_kills','shots','hits','times_bitten','infected_others','looted','crafted','harvested','healed','trades','km_driven','group','aware_since','died','cause'];
  const q=v=>{v=String(v);return/[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
  return[head.join(',')].concat(agents.map(a=>[a.id,a.name,a.age,a.job,statusOf(a)[0],a.kind==='h'?Math.round(a.hp):0,...SKILLS.map(([k])=>Math.round(a[k]*100)),a.stats.zk,a.stats.hk,a.stats.shots,a.stats.hits,a.stats.bitten,a.stats.spread,a.stats.looted,a.stats.crafted,a.stats.harvest,a.stats.healed,a.stats.trades,(a.stats.driven*2/1000).toFixed(2),a.group?a.group.name:'',a.awareAt||'',a.diedAt||'',a.cause].map(q).join(','))).join('\n')}
function csvTimeline(){return'game_hour,time,healthy,infected,zombies,dead,groups,aware\n'+timeline.map(d=>[d.t.toFixed(1),d.stamp,d.h,d.i,d.z,d.d,d.g,d.aware].join(',')).join('\n')}
function copy(txt,label){const fb=()=>{$('#copyTxt').value=txt;$('#copyM').classList.add('show');$('#copyTxt').select()};try{navigator.clipboard.writeText(txt).then(()=>toast(label||('Copied '+txt.split('\n').length+' rows to the clipboard.')),fb)}catch(e){fb()}}

/* ---------------- save / load ---------------- */
const SLOTS=[['auto','Autosave'],['1','Slot 1'],['2','Slot 2'],['3','Slot 3']];
const hasLZ=()=>typeof LZString!=='undefined';
function readMeta(){try{return JSON.parse(localStorage.getItem('osim_meta')||'{}')}catch(e){return{}}}
function saveSlot(k,quiet){
  if(demo)return false;
  try{const json=JSON.stringify(serialize(false));const data=hasLZ()?'LZ:'+LZString.compressToUTF16(json):'RAW:'+json;localStorage.setItem('osim_slot_'+k,data);
    const m=readMeta();const c=counts();m[k]={when:new Date().toLocaleString(),stamp:stamp(),map:CFG.map,seed:CFG.seed,alive:c.h+c.i,z:c.z,ctrl:ctrl?ctrl.name:null};localStorage.setItem('osim_meta',JSON.stringify(m));if(!quiet)toast('Saved to '+SLOTS.find(s=>s[0]===k)[1]+'.');return true}
  catch(e){if(!quiet)$('#saveMsg').textContent='This browser refused to store the save ('+(e.name||'error')+'). Use "Copy save to clipboard" instead.';return false}}
function loadSlot(k){try{const raw=localStorage.getItem('osim_slot_'+k);if(!raw)return;const json=raw.startsWith('LZ:')?LZString.decompressFromUTF16(raw.slice(3)):raw.slice(4);applyState(JSON.parse(json));toast('Loaded '+SLOTS.find(s=>s[0]===k)[1]+'. Paused, press Resume.')}catch(e){$('#saveMsg').textContent='That save could not be loaded.'}}
function applyState(st){demo=false;offerCur=null;$('#offer').classList.remove('show');bannerT=0;$('#banner').classList.remove('show');RP.on=false;$('#rpbar').classList.remove('show');deserialize(st);FX.parts=[];FX.decals=[];FX.floats=[];FX.bubbles=[];bannerQ.length=0;initBuffer();resize();fit();if(ctrl)cam.z=3.5;
  paused=true;syncPause();$('#setup').classList.remove('show');$('#saveM').classList.remove('show');$('#endM').classList.remove('show');setTab('ov');renderHud();renderTop();feedDirty=true;chartDirty=true;lastAuto=simT}
function renderSlots(){const m=readMeta();$('#slots').innerHTML=SLOTS.map(([k,n])=>{const s=m[k];return'<div class="slot"><div><b>'+n+'</b><div class="meta">'+(s?esc(s.stamp)+' · '+esc(s.map)+' · '+s.alive+' alive, '+s.z+' zombies'+(s.ctrl?' · playing '+esc(s.ctrl):'')+'<br>Saved '+esc(s.when):'Empty')+'</div></div><div class="btns">'+(k!=='auto'&&!demo?'<button data-sv="'+k+'">Save here</button>':'')+(s?'<button data-ld="'+k+'">Load</button><button data-dl="'+k+'" aria-label="Delete '+n+'">Delete</button>':'')+'</div></div>'}).join('');
  $$('[data-sv]').forEach(b=>b.onclick=()=>{saveSlot(b.dataset.sv);renderSlots()});$$('[data-ld]').forEach(b=>b.onclick=()=>loadSlot(b.dataset.ld));
  $$('[data-dl]').forEach(b=>b.onclick=()=>{if(b.dataset.armed){localStorage.removeItem('osim_slot_'+b.dataset.dl);const mm=readMeta();delete mm[b.dataset.dl];localStorage.setItem('osim_meta',JSON.stringify(mm));renderSlots()}else{b.dataset.armed=1;b.textContent='Confirm delete'}})}
function openSave(){$('#saveMsg').textContent=hasLZ()?'':'Compression library unavailable, so saves are larger than usual.';renderSlots();$('#expBtn').disabled=demo;$('#saveM').classList.add('show')}
$('#expBtn').onclick=()=>{if(demo)return;const json=JSON.stringify(serialize($('#expReplay').checked));const txt=hasLZ()?'OSIM1:'+LZString.compressToBase64(json):json;copy(txt,'Save copied ('+Math.round(txt.length/1024)+' KB). Paste it into Save / Load on any device.')};
$('#impShow').onclick=()=>{$('#impBox').style.display='block';$('#impTxt').focus()};
$('#impBtn').onclick=()=>{const t=$('#impTxt').value.trim();try{const json=t.startsWith('OSIM1:')?LZString.decompressFromBase64(t.slice(6)):t;applyState(JSON.parse(json));toast('Save imported. Paused, press Resume.')}catch(e){$('#saveMsg').textContent='That text is not a valid save.'}};

/* ---------------- replay ---------------- */
function enterReplay(){if(demo||REC.frames.length<3){toast('Nothing to replay yet.');return}RP.on=true;RP.playing=true;RP.t=REC.frames[0].t;closeOffer(false);$('#rpbar').classList.add('show');$('#bReplay').classList.add('on');drawMarks();renderHud();feedDirty=true;toast('Replay: drag the timeline or click a marker. The live game is paused.')}
function exitReplay(){RP.on=false;$('#rpbar').classList.remove('show');$('#bReplay').classList.remove('on');renderHud();feedDirty=true;chartDirty=true;if(agents)for(const a of agents){a.dX=a.x;a.dY=a.y}}
function rpRange(){const F=REC.frames;return[F[0].t,F[F.length-1].t]}
function drawMarks(){const c=$('#rpMarks'),r=c.getBoundingClientRect();if(!r.width)return;c.width=r.width*dpr;c.height=r.height*dpr;const g=c.getContext('2d');g.scale(dpr,dpr);const[t0,t1]=rpRange();
  for(const e of events){if(!e.major||e.st<t0)continue;const x=(e.st-t0)/((t1-t0)||1)*r.width;g.fillStyle=e.cls==='dip'?'#d6b8ff':e.cls==='grp'?'#f0cc8c':'#ff7a7a';g.fillRect(x-1,2,2,10)}
  for(const tl of timeline){if(tl.st<t0)continue;const x=(tl.st-t0)/((t1-t0)||1)*r.width,h=Math.min(10,tl.z/Math.max(1,peakZ)*10);g.fillStyle='rgba(156,204,60,.35)';g.fillRect(x,12-h,2,h)}}
$('#rpSlider').addEventListener('input',e=>{const[t0,t1]=rpRange();RP.t=t0+(t1-t0)*e.target.value/1000;feedDirty=true});
$('#rpMarks').parentElement.addEventListener('dblclick',e=>{const r=e.currentTarget.getBoundingClientRect(),[t0,t1]=rpRange();const t=t0+(t1-t0)*(e.clientX-r.left)/r.width;let best=null,bd=1e9;for(const ev_ of events)if(ev_.major&&Math.abs(ev_.st-t)<bd){bd=Math.abs(ev_.st-t);best=ev_}if(best){RP.t=Math.max(t0,best.st-6);toast(best.text)}});
$('#rpPlay').onclick=()=>{RP.playing=!RP.playing;$('#rpPlay').textContent=RP.playing?'Pause':'Play'};
$('#rpSpeed').onchange=e=>RP.speed=+e.target.value;$('#rpExit').onclick=exitReplay;
function replayTick(dt){if(!RP.on)return;const[t0,t1]=rpRange();if(RP.playing){RP.t=Math.min(t1,RP.t+dt*RP.speed);if(RP.t>=t1){RP.playing=false;$('#rpPlay').textContent='Play'}}
  $('#rpSlider').value=Math.round((RP.t-t0)/((t1-t0)||1)*1000);$('#rpTime').textContent=stampAt(RP.t)}

/* ---------------- end of game ---------------- */
endGame=function(win){if(demo){ended=true;return}ended=true;const alive=agents.filter(a=>a.kind==='h');const tk=agents.slice().sort((a,b)=>b.stats.zk-a.stats.zk).slice(0,5);
  V.banner(win?'Outbreak contained':'Humanity has fallen',stamp());
  $('#endCard').innerHTML='<div class="kicker">'+esc(stamp())+'</div><h2>'+(win?'The outbreak is contained':'Humanity has fallen')+'</h2><p class="lead">'+(win?alive.length+' of '+popInit+' people made it.':'The last survivor died on '+stamp()+'.')+' The dead peaked at '+peakZ+'. Survivors destroyed '+agents.reduce((s,a)=>s+a.stats.zk,0)+' zombies, made '+GS.trades+' deals with you, harvested '+GS.harvested+' food and launched '+GS.raids+' raids on each other.</p>'+
  '<h3 class="sec">Top fighters</h3><table><tbody>'+tk.map(a=>'<tr><td>'+esc(a.name)+'</td><td class="muted">'+esc(a.job)+'</td><td>'+statusOf(a)[0]+'</td><td class="n">'+a.stats.zk+' kills</td></tr>').join('')+'</tbody></table>'+
  '<div class="go"><button id="endRp">Watch the replay</button><button id="keepW">Keep watching</button><button class="primary" id="againB">New game</button></div>';
  $('#endM').classList.add('show');$('#keepW').onclick=()=>$('#endM').classList.remove('show');$('#againB').onclick=()=>{$('#endM').classList.remove('show');openSetup()};$('#endRp').onclick=()=>{$('#endM').classList.remove('show');enterReplay()}};

/* ---------------- setup & init ---------------- */
function startGame(cfg,isDemo){
  demo=!!isDemo;exitReplay();initWorld(cfg);initBuffer();FX.parts=[];FX.decals=[];FX.floats=[];FX.bubbles=[];bannerQ.length=0;bannerT=0;$('#banner').classList.remove('show');
  resize();fit();renderTop();renderHud();setTab('ov');personDirty=true;feedDirty=true;lastAuto=0;offerCur=null;$('#offer').classList.remove('show');
  if(isDemo){spd=4;cam.z*=1.6}else{spd=+($('[data-sp].on')||{dataset:{sp:1}}).dataset.sp;V.banner('Day 1',stampAt(0).split(' ')[1]+' · '+popInit+' residents. Nobody knows yet.')}
  if(cfg.ctrl&&!isDemo){const c=agents.filter(a=>!a.inf);takeControl(pick(c.length?c:agents))}
  paused=false;syncPause();
}
function readCfg(){return{map:$('#cMap').value,seed:$('#cSeed').value||'1',pop:+$('#cPop').value,inf:+$('#cInf').value,incMin:+$('#cIncMin').value,incMax:Math.max(+$('#cIncMin').value,+$('#cIncMax').value),bite:+$('#cBite').value,zs:+$('#cZs').value,zhp:+$('#cZhp').value,guns:+$('#cGuns').value,bc:+$('#cBc').value,start:+$('#cStart').value,rise:$('#cRise').checked,ctrl:$('#cCtrl').checked}}
const OUT={cPop:v=>v,cInf:v=>v,cIncMin:v=>v+'h',cIncMax:v=>v+'h',cBite:v=>Math.round(v*100)+'%',cZs:v=>(+v).toFixed(1)+'×',cZhp:v=>v,cGuns:v=>Math.round(v*100)+'%',cBc:v=>+v?v+'h':'Never',cStart:v=>String(v).padStart(2,'0')+':00'};
function syncOut(){for(const[id,f]of Object.entries(OUT))$('#o'+id.slice(1)).textContent=f($('#'+id).value)}
function openSetup(){if(!demo){paused=true;syncPause()}$('#cancelSetup').style.display=demo?'none':'';$('#setup').classList.add('show')}
const PRE={town:{cMap:'town',cPop:160,cInf:1,cZs:1,cBc:16},city:{cMap:'city',cPop:450,cInf:4,cZs:1.1,cBc:12},region:{cMap:'region',cPop:600,cInf:5,cZs:1,cBc:14}};
$$('[data-pre]').forEach(b=>b.onclick=()=>{for(const[k,v]of Object.entries(PRE[b.dataset.pre]))$('#'+k).value=v;syncOut()});
$$('#cfgForm input,#cfgForm select').forEach(i=>i.addEventListener('input',syncOut));
try{const s=JSON.parse(localStorage.getItem('outbreakCfg2')||'null');if(s)for(const[k,v]of Object.entries(s)){const el=$('#'+k);if(el){if(el.type==='checkbox')el.checked=v;else el.value=v}}}catch(e){}
syncOut();
$('#startBtn').onclick=()=>{AU.init();if(AU.c&&AU.c.state==='suspended')AU.c.resume();const c=readCfg();try{const s={};$$('#cfgForm input,#cfgForm select').forEach(i=>s[i.id]=i.type==='checkbox'?i.checked:i.value);localStorage.setItem('outbreakCfg2',JSON.stringify(s))}catch(e){}$('#setup').classList.remove('show');startGame(c,false)};
$('#cancelSetup').onclick=()=>{$('#setup').classList.remove('show');paused=false;syncPause()};
$('#loadFromSetup').onclick=()=>{AU.init();openSave()};
$('#cfgForm').addEventListener('submit',e=>e.preventDefault());

/* ---------------- header & panel controls ---------------- */
function syncPause(){$('#bPause').textContent=paused?'Resume':'Pause'}
$('#bNew').onclick=openSetup;
$('#bHelp').onclick=()=>$('#help').classList.add('show');$('#closeHelp').onclick=()=>$('#help').classList.remove('show');$('#closeCopy').onclick=()=>$('#copyM').classList.remove('show');
$('#bSave').onclick=openSave;$('#closeSave').onclick=()=>$('#saveM').classList.remove('show');
$('#bReplay').onclick=()=>RP.on?exitReplay():enterReplay();
$('#bPause').onclick=()=>{paused=!paused;syncPause()};
$$('[data-sp]').forEach(b=>b.onclick=()=>{spd=+b.dataset.sp;$$('[data-sp]').forEach(x=>x.classList.toggle('on',x===b));if(paused){paused=false;syncPause()}});
$('#bReveal').onclick=e=>{reveal=!reveal;e.currentTarget.classList.toggle('on',reveal);chartDirty=true;personDirty=true};
$('#bLabels').onclick=e=>{showLabels=!showLabels;e.currentTarget.classList.toggle('on',showLabels)};
$('#bSound').onclick=e=>{AU.init();if(AU.c&&AU.c.state==='suspended')AU.c.resume();AU.setOn(!AU.on);e.currentTarget.classList.toggle('on',AU.on)};
function toggleMini(){const on=mini.style.display==='none';mini.style.display=on?'':'none';$('#bMini').classList.toggle('on',on);miniDirty=true}
$('#bMini').onclick=toggleMini;
$$('#tabs button').forEach(b=>b.onclick=()=>setTab(b.dataset.t));
$('#rSearch').addEventListener('input',renderRoster);$('#rFilter').addEventListener('change',renderRoster);
$('#roster thead').addEventListener('click',e=>{const k=e.target.closest('th')?.dataset.k;if(!k)return;rSort=rSort.k===k?{k,d:-rSort.d}:{k,d:1};renderRoster()});
document.addEventListener('click',e=>{if(!e.target.closest('.side'))return;const tr=e.target.closest('tr[data-id]');if(tr){selectAgent(agents[+tr.dataset.id],true);setTab('pe');return}
  const gl=e.target.closest('[data-gl]');if(gl){selectAgent(agents[+gl.dataset.gl],true);return}
  const tv=e.target.closest('tr[data-v]');if(tv){const v=vehicles[+tv.dataset.v];cam.x=v.x*TILE;cam.y=v.y*TILE;cam.z=Math.max(cam.z,3.2);follow=false;return}
  const tf=e.target.closest('tr[data-f]');if(tf){const f=fields[+tf.dataset.f];cam.x=(f.x+f.w/2)*TILE;cam.y=(f.y+f.h/2)*TILE;cam.z=Math.max(cam.z,2.6);follow=false}});
$('#cpRoster').onclick=()=>copy(csvRoster());$('#cpRoster2').onclick=()=>copy(csvRoster());$('#cpTimeline').onclick=()=>copy(csvTimeline());
$('#zIn').onclick=()=>{cam.z=Math.min(9,cam.z*1.4)};$('#zOut').onclick=()=>{cam.z=Math.max(.3,cam.z/1.4)};$('#zFit').onclick=()=>{follow=false;fit()};

/* ---------------- map input ---------------- */
let drag=null;
cv.addEventListener('contextmenu',e=>e.preventDefault());
cv.addEventListener('pointerdown',e=>{AU.init();cv.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,cx:cam.x,cy:cam.y,moved:false,btn:e.button}});
cv.addEventListener('pointermove',e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.abs(dx)+Math.abs(dy)>5)drag.moved=true;if(drag.moved&&(!ctrl||drag.btn!==0||RP.on)){follow=false;cam.x=drag.cx-dx/cam.z;cam.y=drag.cy-dy/cam.z}});
cv.addEventListener('pointerup',e=>{if(!drag)return;const d=drag;drag=null;if(d.moved)return;const r=cv.getBoundingClientRect();const[wx,wy]=toWorld(e.clientX-r.left,e.clientY-r.top);
  if(ctrl&&d.btn===0&&!RP.on&&!demo){playerShoot(wx,wy);return}
  let best=null,bd=1.4;for(const a of agents){if(a.dS===7)continue;const dd=Math.hypot(a.dX-wx,a.dY-wy);if(dd<bd&&(a.dS<5||dd<.6)){bd=dd;best=a}}
  if(!best)for(const v of vehicles){if(Math.hypot(v.dX-wx,v.dY-wy)<1.2&&v.driver){best=v.driver;break}}
  if(best){selectAgent(best,false);setTab('pe')}});
cv.addEventListener('wheel',e=>{e.preventDefault();const r=cv.getBoundingClientRect(),sx=e.clientX-r.left,sy=e.clientY-r.top;const[wx,wy]=toWorld(sx,sy);cam.z=clamp(cam.z*(e.deltaY<0?1.15:1/1.15),.3,9);const[nx,ny]=toWorld(sx,sy);cam.x+=(wx-nx)*TILE;cam.y+=(wy-ny)*TILE},{passive:false});
window.addEventListener('keydown',e=>{if(e.target.matches('input,select,textarea'))return;const k=e.key.toLowerCase();
  if(k==='escape'){if($('#negoM').classList.contains('show')){closeNego();return}if(ctrl){ctrl=null;renderHud();personDirty=true;toast('Control released. The AI takes over.')}$$('.modal').forEach(m=>{if(m.id!=='setup'||!demo)m.classList.remove('show')});return}
  if($$('.modal.show').length)return;
  if(k==='m'){toggleMini();return}
  if(k==='p'&&(!ctrl||e.shiftKey)){$('#bPause').click();return}
  if(RP.on||demo)return;
  keys[k]=true;if(k==='shift')keys.shift=true;
  if(ctrl){if([' ','arrowup','arrowdown','arrowleft','arrowright'].includes(k))e.preventDefault();
    if(k==='n'){const t=nearestTo(ctrl,4,o=>o.kind==='h'&&!o.veh&&!(ctrl.group&&o.group===ctrl.group));if(t)openNego(t);else hudMsg('Nobody close enough to talk to.');return}
    if(!['w','a','s','d','shift','arrowup','arrowdown','arrowleft','arrowright'].includes(k))playerKey(k)}
  else if(k==='?')$('#help').classList.add('show')});
window.addEventListener('keyup',e=>{keys[e.key.toLowerCase()]=false;if(e.key==='Shift')keys.shift=false});
window.addEventListener('blur',()=>{for(const k in keys)keys[k]=false});
const ro=new ResizeObserver(()=>{resize();chartDirty=true;miniDirty=true;if(RP.on)drawMarks()});ro.observe(stage);

/* ---------------- main loop ---------------- */
let last=performance.now(),acc=0,uiT=0,rosterT=0,miniT2=0,heavyT=0;
function frame(now){
  const fdt=Math.min(.1,(now-last)/1000);last=now;
  const setupOpen=$('#setup').classList.contains('show');
  const running=W&&!RP.on&&(demo||(!paused&&!setupOpen&&!$('#saveM').classList.contains('show')));
  if(running){acc+=fdt*spd;let n=0;while(acc>=.1&&n<40){step(.1);acc-=.1;n++}if(n>=40)acc=0}
  stepFX(running?fdt*Math.min(spd,3):RP.on?fdt:0);
  replayTick(fdt);
  try{render(fdt)}catch(err){console.error(err)}
  uiT+=fdt;rosterT+=fdt;miniT2+=fdt;heavyT+=fdt;
  if(miniT2>.2){miniT2=0;drawMini()}
  bannerTick(fdt);
  if(offerCur){offerT-=fdt*(paused?0:1);const t=$('#ofT');if(t)t.style.width=clamp(offerT/20*100,0,100)+'%';if(offerT<=0)closeOffer(false)}
  if(W&&uiT>.3){uiT=0;AU.tick();renderTop();if(ctrl)renderHud();if(feedDirty){renderFeed();feedDirty=false}
    if(curTab==='ov'){if(chartDirty||RP.on){renderChart();chartDirty=false}if(heavyT>1){heavyT=0;renderOverview()}}
    if(curTab==='pe'&&(personDirty||running))renderPerson();
    if(curTab==='gr'&&heavyT>1.2){heavyT=0;renderGroupsTab()}}
  if(W&&curTab==='ro'&&rosterT>1.5&&running){rosterT=0;renderRoster()}
  if(!demo&&W&&!RP.on&&simT-lastAuto>6*HOUR){lastAuto=simT;saveSlot('auto',true)}
  requestAnimationFrame(frame);
}
resize();
startGame({map:'town',seed:String(Math.floor(Math.random()*1e6)),pop:170,inf:6,incMin:.5,incMax:2,bite:.8,zs:1,zhp:70,guns:.2,bc:6,start:17,rise:false,ctrl:false},true);
requestAnimationFrame(frame);
window.__sim={startGame,readCfg,step,counts,serialize,applyState,agents:()=>agents,groups:()=>groups,events:()=>events,timeline:()=>timeline,vehicles:()=>vehicles,fields:()=>fields,enterReplay,exitReplay,RP,REC,cam,setDemo:v=>demo=v};
