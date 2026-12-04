'use strict';
/* =====================================================================
   OUTBREAK.SIM — rendering, effects, audio, minimap
   ===================================================================== */
const RES=16;
const cv=document.getElementById('cv'),ctx=cv.getContext('2d'),stage=document.getElementById('stage');
const lightCv=document.createElement('canvas'),lctx=lightCv.getContext('2d');
let buf=null,bctx=null,cw=0,ch=0,dpr=1;
const cam={x:0,y:0,z:1,shake:0};
let follow=false,showLabels=false,reveal=true,vclock=0;
const FX={parts:[],decals:[],floats:[],bubbles:[],muzz:[],swings:[],pings:[],booms:[]};
const hash=(x,y)=>{const s=Math.sin(x*127.1+y*311.7)*43758.5453;return s-Math.floor(s)};
function mix(a,b,t){const p=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];const A=p(a),B=p(b);return'rgb('+A.map((v,i)=>Math.round(v+(B[i]-v)*t)).join(',')+')'}
function shade(h,f){const p=[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];return'rgb('+p.map(v=>clamp(Math.round(v*f),0,255)).join(',')+')'}

/* ---------------- terrain & interiors baked to a buffer ---------------- */
const FLOORC={wood:'#6b4f37',carpet:'#4b4a58',tile:'#8e8b82',tileW:'#bdbcb4',concrete:'#64625c',checker:'#d6d1c6',hay:'#7d6b3c'};
function initBuffer(){buf=document.createElement('canvas');buf.width=W*RES;buf.height=H*RES;bctx=buf.getContext('2d');paintRegion(0,0,W,H);for(const b of buildings)drawProps(b);miniDirty=true}
function paintRegion(x0,y0,w,h){
  x0=Math.max(0,x0);y0=Math.max(0,y0);const x1=Math.min(W,x0+w),y1=Math.min(H,y0+h);
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)drawTile(x,y);
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)if(tiles[y*W+x]===T.TREE)drawTree(x,y);
}
V.tilesChanged=(x,y,w,h)=>{if(!buf)return;paintRegion(x,y,w,h);miniDirty=true};
function drawTile(x,y){
  const i=y*W+x,t=tiles[i],px=x*RES,py=y*RES,n=hash(x,y),c=bctx;
  const fr=(col,a,b,w,h)=>{c.fillStyle=col;c.fillRect(px+a,py+b,w,h)};
  if(t===T.GRASS||t===T.TREE){
    const side=t===T.GRASS&&(getT(x-1,y)===T.ROAD||getT(x+1,y)===T.ROAD||getT(x,y-1)===T.ROAD||getT(x,y+1)===T.ROAD);
    if(side){fr(n<.5?'#57554e':'#5b5952',0,0,RES,RES);c.strokeStyle='rgba(0,0,0,.18)';c.lineWidth=1;c.strokeRect(px+.5,py+.5,RES-1,RES-1);if(n>.93)fr('#3e3c37',RES*.3,RES*.4,3,2);return}
    fr(mix('#1f2c1c','#2a3a22',n),0,0,RES,RES);
    for(let k=0;k<5;k++){const h1=hash(x*7+k,y*3-k);fr(h1<.5?'rgba(80,110,60,.35)':'rgba(10,20,8,.35)',h1*RES,hash(x+k,y*5+k)*RES,1,2)}
    if(n>.975)fr(['#d8c860','#e0e0e0','#c86a8a'][Math.floor(n*1000)%3],RES*hash(y,x),RES*hash(x,x),2,2);
    return}
  if(t===T.ROAD){fr('#2a2c2e',0,0,RES,RES);for(let k=0;k<4;k++)fr(hash(x*3+k,y)<.5?'#323538':'#232527',hash(x+k,y*9)*RES,hash(x*2,y+k)*RES,1,1);
    const R_=(a,b)=>getT(x+a,y+b)===T.ROAD;
    if(!R_(0,-1)&&R_(0,1)&&!R_(0,2)&&R_(-1,0)&&R_(1,0)&&(x%3)!==0)fr('#c2ad4c',0,RES-1,RES*.6,2);
    if(!R_(-1,0)&&R_(1,0)&&!R_(2,0)&&R_(0,-1)&&R_(0,1)&&(y%3)!==0)fr('#c2ad4c',RES-1,0,2,RES*.6);
    if(n>.96){c.strokeStyle='rgba(0,0,0,.4)';c.beginPath();c.moveTo(px+2,py+n*RES);c.lineTo(px+RES*.6,py+RES*.5);c.lineTo(px+RES-2,py+RES*hash(y,x));c.stroke()}
    return}
  if(t===T.FARM){fr('#3c2e1e',0,0,RES,RES);for(let k=2;k<RES;k+=4)fr('#2c2115',0,k,RES,1.5);if(n>.9)fr('#4a3a26',n*RES,(1-n)*RES,2,1);return}
  if(t===T.WATER){fr(mix('#14303f','#183a4c',n),0,0,RES,RES);const shore=[[1,0],[-1,0],[0,1],[0,-1]].filter(([a,b])=>getT(x+a,y+b)!==T.WATER);for(const[a,b]of shore){c.fillStyle='rgba(120,160,150,.25)';c.fillRect(px+(a>0?RES-3:0),py+(b>0?RES-3:0),a?3:RES,b?3:RES)}return}
  const b=buildings[bldMap[i]],def=b?BT[b.type]:BT.house;
  if(t===T.WALL){const wc=def.wall;fr(wc,0,0,RES,RES);fr(shade(wc,1.35),0,0,RES,4);fr(shade(wc,.65),0,RES-2,RES,2);
    if(def.floor==='wood'||b&&b.type==='house'){c.fillStyle='rgba(0,0,0,.18)';for(let k=6;k<RES;k+=5)c.fillRect(px,py+k,RES,1)}return}
  const fc=FLOORC[def.floor]||'#777';
  drawFloor(px,py,x,y,def.floor,fc,n);
  if(t===T.DOOR){c.fillStyle='rgba(0,0,0,.25)';c.fillRect(px,py,RES,RES);const vert=getT(x-1,y)===T.WALL||getT(x+1,y)===T.WALL;c.fillStyle='#8a5a32';if(vert){c.fillRect(px+1,py+RES/2-1.5,RES*.75,3)}else{c.fillRect(px+RES/2-1.5,py+1,3,RES*.75)}c.fillStyle='#d8b060';c.fillRect(px+(vert?RES*.6:RES/2-1),py+(vert?RES/2-1:RES*.6),2,2)}
}
function drawFloor(px,py,x,y,kind,fc,n){const c=bctx;c.fillStyle=fc;c.fillRect(px,py,RES,RES);
  if(kind==='wood'){c.fillStyle='rgba(0,0,0,.2)';for(let k=0;k<RES;k+=4)c.fillRect(px,py+k,RES,1);c.fillRect(px+((y*5)%RES),py,1,RES)}
  else if(kind==='tile'||kind==='tileW'){c.strokeStyle='rgba(0,0,0,.14)';c.lineWidth=1;c.strokeRect(px+.5,py+.5,RES/2,RES/2);c.strokeRect(px+RES/2+.5,py+RES/2+.5,RES/2-1,RES/2-1)}
  else if(kind==='checker'){c.fillStyle='#2a2826';for(let a=0;a<2;a++)for(let b=0;b<2;b++)if((a+b+x+y)%2)c.fillRect(px+a*RES/2,py+b*RES/2,RES/2,RES/2)}
  else if(kind==='concrete'){for(let k=0;k<5;k++){c.fillStyle=hash(x+k,y-k)<.5?'rgba(255,255,255,.06)':'rgba(0,0,0,.12)';c.fillRect(px+hash(x*k,y)*RES,py+hash(x,y*k)*RES,2,2)}}
  else if(kind==='carpet'){c.fillStyle='rgba(255,255,255,.04)';if(n>.5)c.fillRect(px,py,RES,RES)}
  else if(kind==='hay'){c.strokeStyle='rgba(220,190,100,.3)';c.beginPath();for(let k=0;k<4;k++){c.moveTo(px+hash(x+k,y)*RES,py+hash(x,y+k)*RES);c.lineTo(px+hash(y+k,x)*RES,py+hash(y,x+k)*RES)}c.stroke()}
}
function drawTree(x,y){const c=bctx,cx=x*RES+RES/2,cy=y*RES+RES/2,n=hash(x,y),r=RES*(.62+n*.25);
  c.fillStyle='rgba(0,0,0,.35)';c.beginPath();c.ellipse(cx+4,cy+5,r,r*.8,0,0,7);c.fill();
  const g=c.createRadialGradient(cx-r*.3,cy-r*.3,1,cx,cy,r);g.addColorStop(0,n>.5?'#3f6a34':'#4a6e2e');g.addColorStop(1,n>.5?'#1b3a1e':'#203a18');
  c.fillStyle=g;c.beginPath();for(let k=0;k<7;k++){const a=k/7*Math.PI*2,rr=r*(.75+hash(x+k,y)*.3);c.moveTo(cx+Math.cos(a)*rr*.55,cy+Math.sin(a)*rr*.55);c.arc(cx+Math.cos(a)*rr*.45,cy+Math.sin(a)*rr*.45,rr*.55,0,7)}c.fill();
  c.fillStyle='rgba(160,200,110,.18)';c.beginPath();c.arc(cx-r*.3,cy-r*.35,r*.35,0,7);c.fill()}
function drawProps(b){
  const c=bctx;let s=b.id*9973+12345;const rnd=()=>(s=(s*16807)%2147483647)/2147483647;
  const ix=b.x+1,iy=b.y+1,iw=b.w-2,ih=b.h-2;if(iw<2||ih<2)return;
  const P=v=>v*RES;
  const box=(x,y,w,h,col,st)=>{c.fillStyle=col;c.fillRect(P(x),P(y),P(w),P(h));if(st){c.strokeStyle=st;c.lineWidth=1;c.strokeRect(P(x)+.5,P(y)+.5,P(w)-1,P(h)-1)}};
  const circ=(x,y,r,col)=>{c.fillStyle=col;c.beginPath();c.arc(P(x),P(y),P(r),0,7);c.fill()};
  const bed=(x,y,blanket)=>{box(x,y,.95,1.6,'#e8e4da','#9a968c');box(x+.08,y+.08,.79,.32,'#ffffff');box(x,y+.55,.95,1.05,blanket)};
  const crate=(x,y,sz)=>{box(x,y,sz,sz,'#8a6234','#5a3e20');c.strokeStyle='#5a3e20';c.beginPath();c.moveTo(P(x),P(y));c.lineTo(P(x+sz),P(y+sz));c.moveTo(P(x+sz),P(y));c.lineTo(P(x),P(y+sz));c.stroke()};
  const shelfRow=(x,y,w,full)=>{box(x,y,w,.45,'#7a746a','#4a4640');for(let k=0;k<w*4;k++)if(rnd()<full){c.fillStyle=['#c94a4a','#e0c050','#4a8ac9','#6ac94a','#e8e8e8','#c97a3a'][Math.floor(rnd()*6)];c.fillRect(P(x+k/4+.03),P(y+.07),P(.16),P(.3))}};
  switch(b.type){
    case'house':{box(ix+iw*.25,iy+ih*.3,iw*.5,ih*.45,pick2(rnd,['#6a3a3a','#3a4a6a','#5a5a3a','#4a3a5a']));bed(ix+.1,iy+.1,pick2(rnd,['#4a6a9a','#9a4a5a','#5a8a5a','#8a7a4a']));
      box(ix+iw-1.3,iy+ih-1,1.1,.7,'#5a3a22','#3a2412');circ(ix+iw-1.45,iy+ih-.65,.16,'#4a3018');circ(ix+iw-.05,iy+ih-.65,.16,'#4a3018');
      if(iw>3)box(ix+iw-.7,iy+.1,.6,1.5,pick2(rnd,['#6a4a3a','#3a5a5a','#7a6a5a']),'#2a2018');circ(ix+.35,iy+ih-.35,.22,'#3f7a3a');break}
    case'apart':{c.fillStyle='#3a3842';for(let k=4;k<iw;k+=4){c.fillRect(P(ix+k),P(iy),3,P(ih*.4));c.fillRect(P(ix+k),P(iy+ih*.6),3,P(ih*.4))}
      for(let k=0;k+3<=iw;k+=4){bed(ix+k+.2,iy+.2,pick2(rnd,['#4a6a9a','#9a4a5a','#5a8a5a']));box(ix+k+1.6,iy+ih-1.2,1.1,.7,'#5a3a22');if(ih>6)bed(ix+k+.2,iy+ih-1.9,pick2(rnd,['#8a7a4a','#4a5a8a']))}break}
    case'store':case'market':case'mall':{for(let y=iy+1;y<iy+ih-1.2;y+=1.6)shelfRow(ix+1,y,iw-2,.8);box(ix+.3,iy+ih-1,2,.6,'#5a5048','#2a2420');box(ix+.6,iy+ih-.85,.4,.3,'#202020');break}
    case'clinic':case'hospital':{for(let x=ix+.3;x+1<ix+iw;x+=1.5){bed(x,iy+.2,'#6a9ab8');if(ih>5)bed(x,iy+ih-1.8,'#6a9ab8')}c.strokeStyle='rgba(140,190,220,.7)';c.lineWidth=2;c.beginPath();c.moveTo(P(ix),P(iy+2.1));c.lineTo(P(ix+iw),P(iy+2.1));c.stroke();box(ix+iw/2-.8,iy+ih/2-.4,1.6,.8,'#e8e8e8','#8a8a8a');break}
    case'police':{for(let x=ix+.5;x+1.3<ix+iw-3;x+=2.2)for(let y=iy+.5;y+.8<iy+ih;y+=2){box(x,y,1.3,.7,'#4a3a2a','#2a2018');box(x+.15,y+.15,.4,.3,'#e8e8e0')}
      c.strokeStyle='#9aa0a8';c.lineWidth=2;for(let k=0;k<6;k++){c.beginPath();c.moveTo(P(ix+iw-2.8+k*.5),P(iy));c.lineTo(P(ix+iw-2.8+k*.5),P(iy+2.2));c.stroke()}box(ix+iw-.6,iy+ih-2.5,.5,2.3,'#3a4a5a','#22303a');break}
    case'gun':{box(ix+.1,iy+.1,iw-.2,.5,'#9ab0b8','#4a5a60');for(let k=0;k<iw-1;k+=.8){c.fillStyle='#1a1a1a';c.fillRect(P(ix+.3+k),P(iy+.25),P(.55),P(.12))}box(ix+.3,iy+ih-.9,iw-.6,.6,'#9ab0b8','#4a5a60');circ(ix+iw/2,iy+ih/2,.6,'#e8e0d0');circ(ix+iw/2,iy+ih/2,.35,'#c03030');circ(ix+iw/2,iy+ih/2,.12,'#e8e0d0');break}
    case'hardware':case'warehouse':{for(let x=ix+.4;x<ix+iw-1;x+=2.4)for(let y=iy+.4;y<iy+ih-1;y+=2.4)if(rnd()<.6){crate(x,y,.9);if(rnd()<.5)crate(x+1,y+.1,.8);if(rnd()<.4)crate(x+.2,y+1,.85)}else box(x,y,1.8,.5,'#4a4a4a','#2a2a2a');break}
    case'school':{box(ix+.5,iy+.05,iw-1,.25,'#2a4a3a');for(let x=ix+.6;x+.6<ix+iw;x+=1.1)for(let y=iy+1.2;y+.4<iy+ih;y+=1.1){box(x,y,.6,.4,'#a07a50','#6a5030')}break}
    case'church':{box(ix+iw/2-.4,iy,.8,ih,'#7a2a2a');for(let y=iy+2;y<iy+ih-.5;y+=1){box(ix+.3,y,iw/2-.9,.35,'#5a3a22');box(ix+iw/2+.6,y,iw/2-.9,.35,'#5a3a22')}box(ix+iw/2-1,iy+.3,2,.8,'#e8e4d8','#9a9488');break}
    case'diner':{box(ix+.2,iy+.2,iw-.4,.6,'#8a2a2a','#4a1414');for(let k=0;k<iw-1;k+=1)circ(ix+.7+k,iy+1.2,.2,'#c8c8c8');for(let x=ix+.4;x+1.4<ix+iw;x+=2){box(x,iy+ih-1.6,1.4,.4,'#b03030');box(x+.2,iy+ih-1.15,1,.5,'#d8d0c0');box(x,iy+ih-.6,1.4,.4,'#b03030')}break}
    case'gas':{for(let y=iy+.5;y<iy+ih-1;y+=1.4)shelfRow(ix+.5,y,iw-2.5,.7);box(ix+iw-1.6,iy+.3,1.3,ih-.6,'#5a5048','#2a2420');break}
    case'office':{for(let x=ix+.4;x+1.2<ix+iw;x+=1.8)for(let y=iy+.4;y+.8<iy+ih;y+=1.7){box(x,y,1.2,.7,'#c8c0b0','#8a8478');box(x+.35,y+.1,.5,.18,'#1a1a1a')}circ(ix+.3,iy+ih-.3,.2,'#3f7a3a');break}
    case'barn':{for(let k=0;k<5;k++){const x=ix+.3+rnd()*(iw-1.5),y=iy+.3+rnd()*(ih-1.3);box(x,y,1.1,.8,'#c8a850','#8a7030')}if(iw>4){box(ix+iw-2.6,iy+ih-1.6,2,1.2,'#3a7a3a','#1a4a1a');circ(ix+iw-2.4,iy+ih-1.5,.35,'#1a1a1a');circ(ix+iw-2.4,iy+ih-.5,.35,'#1a1a1a')}break}
    case'fire':{box(ix+.5,iy+.5,Math.min(iw-1,4.2),1.4,'#b02a22','#6a1410');c.strokeStyle='#c8c8c8';c.lineWidth=1;for(let k=0;k<6;k++){c.beginPath();c.moveTo(P(ix+1+k*.5),P(iy+.8));c.lineTo(P(ix+1+k*.5),P(iy+1.6));c.stroke()}for(let k=0;k<iw-1;k+=.8)box(ix+.2+k,iy+ih-.7,.6,.6,'#5a5a62','#2a2a30');break}
  }
}
function pick2(rnd,a){return a[Math.floor(rnd()*a.length)]}

/* ---------------- effects hooks ---------------- */
const bloodSprites=[0,1,2].map(k=>{const c=document.createElement('canvas');c.width=c.height=48;const g=c.getContext('2d');g.fillStyle='rgba(110,8,12,.85)';for(let i=0;i<9;i++){const a=hash(k,i)*7,r=hash(i,k)*14;g.beginPath();g.arc(24+Math.cos(a)*r,24+Math.sin(a)*r,4+hash(k+i,i)*8,0,7);g.fill()}return c});
const lim=(arr,n)=>{if(arr.length>n)arr.splice(0,arr.length-n)};
V.blood=(x,y,ang,n,pool)=>{for(let i=0;i<n;i++){const a=ang+(Math.random()-.5)*1.6,s=Math.random()*3+1;FX.parts.push({k:'blood',x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,l:.5,m:.5,r:.08+Math.random()*.08})}
  FX.decals.push({x:x+(Math.random()-.5)*.3,y:y+(Math.random()-.5)*.3,r:pool?.9+Math.random()*.4:.3+Math.random()*.25,s:Math.floor(Math.random()*3),rot:Math.random()*6});lim(FX.decals,600);lim(FX.parts,1500)};
V.muzzle=(a,tx,ty,big)=>{FX.muzz.push({x:a.x+Math.cos(a.face)*.7,y:a.y+Math.sin(a.face)*.7,ang:a.face,t:.07,big});for(let i=0;i<4;i++)FX.parts.push({k:'spark',x:a.x+Math.cos(a.face)*.7,y:a.y+Math.sin(a.face)*.7,vx:Math.cos(a.face+(Math.random()-.5))*6,vy:Math.sin(a.face+(Math.random()-.5))*6,l:.12,m:.12,r:.05});if(ctrl&&dist(a,ctrl)<12)cam.shake=Math.max(cam.shake,big?3:1.5)};
V.swing=a=>{FX.swings.push({a,t:.18,ang:a.face})};
V.float=(x,y,text,col)=>{if(/^\+0 /.test(text))return;FX.floats.push({x,y,text,col,t:1.6});lim(FX.floats,60)};
V.say=(a,text)=>{FX.bubbles=FX.bubbles.filter(b=>b.a!==a);FX.bubbles.push({a,text,t:3});lim(FX.bubbles,40)};
V.dust=(x,y,n)=>{for(let i=0;i<n;i++)FX.parts.push({k:'dust',x:x+(Math.random()-.5)*.4,y:y+(Math.random()-.5)*.4,vx:(Math.random()-.5)*.6,vy:(Math.random()-.5)*.6,l:.7,m:.7,r:.15+Math.random()*.15})};
V.explode=(x,y)=>{FX.booms.push({x,y,t:.6});for(let i=0;i<40;i++){const a=Math.random()*7,s=Math.random()*7;FX.parts.push({k:i<25?'fire':'debris',x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,l:.8,m:.8,r:.15+Math.random()*.3})}if(ctrl&&Math.hypot(ctrl.x-x,ctrl.y-y)<20)cam.shake=8};
V.ping=(x,y,col)=>FX.pings.push({x,y,col,t:1.5});
function stepFX(dt){
  for(const p of FX.parts){p.x+=p.vx*dt;p.y+=p.vy*dt;p.vx*=1-dt*4;p.vy*=1-dt*4;p.l-=dt;if(p.k==='smoke'){p.r+=dt*.5;p.vx*=.99}}
  FX.parts=FX.parts.filter(p=>p.l>0);
  for(const k of['floats','bubbles','muzz','swings','pings','booms']){for(const o of FX[k])o.t-=dt;FX[k]=FX[k].filter(o=>o.t>0)}
  for(const f of FX.floats)f.y-=dt*.7;
  for(const v of vehicles)if(v.burnT>0&&Math.random()<dt*14){FX.parts.push({k:Math.random()<.5?'fire':'smoke',x:v.x+(Math.random()-.5)*.8,y:v.y+(Math.random()-.5)*.5,vx:(Math.random()-.5)*.4+.3,vy:-.4-Math.random()*.5,l:1.4,m:1.4,r:.2+Math.random()*.2})}
  if(cam.shake>0)cam.shake=Math.max(0,cam.shake-dt*12);
}

/* ---------------- camera ---------------- */
function resize(){const r=stage.getBoundingClientRect();dpr=Math.min(2,window.devicePixelRatio||1);cw=r.width;ch=r.height;cv.width=Math.round(cw*dpr);cv.height=Math.round(ch*dpr);lightCv.width=Math.max(1,Math.round(cw/2));lightCv.height=Math.max(1,Math.round(ch/2))}
function fit(){cam.z=Math.min(cw/(W*TILE),ch/(H*TILE))*.98;cam.x=W*TILE/2;cam.y=H*TILE/2}
const toScreen=(wx,wy)=>[(wx*TILE-cam.x)*cam.z+cw/2,(wy*TILE-cam.y)*cam.z+ch/2];
const toWorld=(sx,sy)=>[((sx-cw/2)/cam.z+cam.x)/TILE,((sy-ch/2)/cam.z+cam.y)/TILE];

/* ---------------- sprites ---------------- */
function ell(x,y,rx,ry,col){ctx.fillStyle=col;ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,7);ctx.fill()}
function drawPerson(a,x,y,code,ppt){
  const zomb=code===4,ang=a.dF||0,ph=a.dA||0;
  if(ppt<11){ctx.fillStyle=zomb?'#8fb04a':code===3||(code===2&&reveal)?'#e0609a':code===1?'#5cc8e8':'#d8d2c2';ctx.beginPath();ctx.arc(x,y,3.2,0,7);ctx.fill();return}
  if(!a._zs){a._zs=mix(a.skin,'#6f8a5a',.65);a._zc=shade(a.shirt||'#777777',.55);a._zp=shade(a.pants||'#333333',.6)}
  const skin=zomb?a._zs:code===3?mix(a.skin,'#b8c8a0',.45):a.skin,shirt=zomb?a._zc:a.shirt,pants=zomb?a._zp:a.pants;
  ctx.save();ctx.translate(x,y);
  ell(.7,1,3.1,2.2,'rgba(0,0,0,.32)');
  const wob=zomb?Math.sin(ph*.6)*.22:0;ctx.rotate(ang+wob);
  const sw=Math.sin(ph)*(zomb?.8:1.4);
  if(ppt>=18){ell(sw,-1.05,1.45,.78,pants);ell(-sw,1.05,1.45,.78,pants)}
  const swing=a.swingT>0?(1-a.swingT/.25):-1;
  if(zomb){const reach=3.8+Math.sin(ph*.8)*.4+(swing>=0?1.2*Math.sin(swing*Math.PI):0);ctx.strokeStyle=skin;ctx.lineWidth=1.3;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(.3,-2.1);ctx.lineTo(reach,-1.7+Math.sin(ph)*.3);ctx.moveTo(.3,2.1);ctx.lineTo(reach-.3,1.8-Math.sin(ph)*.3);ctx.stroke()}
  else if(a.gun&&code!==0&&ppt>=18){const L_=a.gun.n==='Hunting Rifle'?6.2:a.gun.n==='Shotgun'?5.6:a.gun.n==='AR-15'?5.4:3.8;ctx.fillStyle=a.gun.n==='Shotgun'||a.gun.n==='Hunting Rifle'?'#5a3a22':'#1a1a1a';ctx.fillRect(1.1,-.45,L_,.95);ctx.fillStyle='#1a1a1a';ctx.fillRect(1.1+L_*.45,-.4,L_*.55,.8);ell(2.1,-.95,.85,.8,skin);ell(3,.75,.8,.75,skin)}
  else{if(a.mel&&ppt>=18&&code!==0){const sa=swing>=0?-1.3+swing*2.6:.5;ctx.save();ctx.translate(.4,2.1);ctx.rotate(sa);ctx.strokeStyle=/Machete|Knife/.test(a.mel.n)?'#c8ccd0':/Axe/.test(a.mel.n)?'#7a5030':'#a07a48';ctx.lineWidth=.9;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(4.2,0);ctx.stroke();if(/Axe/.test(a.mel.n))ell(4,0,.7,1,'#b02a22');ctx.restore()}
    ell(-sw*.7,-2.35,.82,.78,skin);ell(sw*.7+(swing>=0?1.5:0),2.35,.82,.78,skin)}
  ctx.fillStyle=shirt;ctx.beginPath();ctx.ellipse(0,0,1.75,2.65,0,0,7);ctx.fill();ctx.strokeStyle='rgba(0,0,0,.35)';ctx.lineWidth=.35;ctx.stroke();
  if(zomb){ell(.4,-.6,.8,.6,'rgba(120,10,10,.75)')}
  else if(code===1&&a.inv&&(a.inv.food>2||a.inv.mats>2))ell(-1.5,0,.8,1.5,'#4a4030');
  ell(.15,0,1.42,1.38,skin);
  ctx.fillStyle=zomb?'#3a3a2a':a.hair;ctx.beginPath();ctx.arc(-.15,0,1.45,Math.PI*.55,Math.PI*1.45);ctx.fill();
  if(zomb&&ppt>=26){ctx.fillStyle='#200';ctx.fillRect(.7,-.6,.4,.35);ctx.fillRect(.7,.25,.4,.35)}
  if(code===3&&ppt>=22){ell(1,-1.2,.25,.25,'rgba(200,230,255,.8)')}
  ctx.restore();
  if(a.flashT>0){ctx.fillStyle='rgba(255,255,255,'+a.flashT*4+')';ctx.beginPath();ctx.arc(x,y,3,0,7);ctx.fill()}
}
function drawCorpse(a,x,y,code,ppt){
  if(ppt<11){ctx.strokeStyle=code===6?'#4a4740':'#6a5a5a';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x-2,y-2);ctx.lineTo(x+2,y+2);ctx.moveTo(x+2,y-2);ctx.lineTo(x-2,y+2);ctx.stroke();return}
  let jx=0,jy=0;if(a.riseT>0&&a.riseT<3&&Math.random()<.5){jx=(Math.random()-.5)*.8;jy=(Math.random()-.5)*.8}
  const fall=a.deathT>0?a.deathT/.6:0;
  ctx.save();ctx.translate(x+jx,y+jy);ctx.rotate(a.cRot);ctx.globalAlpha=1-fall*.5;
  const sk=code===6||a.turnedAt?(a._zs||'#7d8f6a'):a.skin,sh=code===6||a.turnedAt?(a._zc||'#444'):a.shirt;
  ctx.strokeStyle=sk;ctx.lineWidth=1.1;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(-.5,-1.5);ctx.lineTo(-2.4,-3.6);ctx.moveTo(-.5,1.5);ctx.lineTo(1.4,3.4);ctx.stroke();
  ctx.strokeStyle=a.pants||'#333';ctx.lineWidth=1.4;ctx.beginPath();ctx.moveTo(1.6,-.6);ctx.lineTo(4.4,-1.6);ctx.moveTo(1.6,.6);ctx.lineTo(4.2,1.4);ctx.stroke();
  ctx.fillStyle=sh;ctx.beginPath();ctx.ellipse(0,0,2.4,1.7,0,0,7);ctx.fill();
  ell(-3,0,1.3,1.25,sk);ctx.fillStyle=a.hair||'#222';ctx.beginPath();ctx.arc(-3.2,0,1.3,Math.PI*.5,Math.PI*1.5);ctx.fill();
  ctx.restore();ctx.globalAlpha=1;
}
function drawCar(v,x,y,ang,fl){
  const vt=VT[v.type],L_=vt.len*TILE,Wd=vt.wid*TILE,wr=fl&1,driven=fl&2;
  ctx.save();ctx.translate(x,y);
  ctx.save();ctx.translate(1.3,1.8);ctx.rotate(ang);ctx.fillStyle='rgba(0,0,0,.4)';rr(-L_/2,-Wd/2,L_,Wd,2.2);ctx.fill();ctx.restore();
  ctx.rotate(ang);
  const body=wr?'#2a2522':v.col;ctx.fillStyle=body;rr(-L_/2,-Wd/2,L_,Wd,2.2);ctx.fill();
  if(!wr){const g=ctx.createLinearGradient(0,-Wd/2,0,Wd/2);g.addColorStop(0,'rgba(255,255,255,.22)');g.addColorStop(.5,'rgba(255,255,255,0)');g.addColorStop(1,'rgba(0,0,0,.25)');ctx.fillStyle=g;rr(-L_/2,-Wd/2,L_,Wd,2.2);ctx.fill()}
  const glass=wr?'#111':'#22323c';
  if(v.type==='pickup'){ctx.fillStyle=glass;ctx.fillRect(L_*.08,-Wd*.38,L_*.14,Wd*.76);ctx.fillStyle=shade(v.col,1.12);ctx.fillRect(-L_*.08,-Wd*.4,L_*.16,Wd*.8);ctx.fillStyle=wr?'#1a1614':shade(v.col,.6);ctx.fillRect(-L_*.47,-Wd*.4,L_*.36,Wd*.8);ctx.strokeStyle='rgba(0,0,0,.4)';ctx.lineWidth=.4;for(let k=1;k<4;k++){ctx.beginPath();ctx.moveTo(-L_*.47+k*L_*.09,-Wd*.4);ctx.lineTo(-L_*.47+k*L_*.09,Wd*.4);ctx.stroke()}}
  else if(v.type==='van'||v.type==='ambulance'){ctx.fillStyle=glass;ctx.fillRect(L_*.26,-Wd*.38,L_*.12,Wd*.76);ctx.fillStyle=shade(wr?'#2a2522':v.col,1.08);ctx.fillRect(-L_*.46,-Wd*.42,L_*.7,Wd*.84);if(v.type==='ambulance'&&!wr){ctx.fillStyle='#c02020';ctx.fillRect(-L_*.46,-Wd*.08,L_*.7,Wd*.16);ctx.fillRect(-L_*.2,-Wd*.3,Wd*.12,Wd*.6)}}
  else{ctx.fillStyle=glass;ctx.fillRect(L_*.12,-Wd*.38,L_*.16,Wd*.76);ctx.fillRect(-L_*.34,-Wd*.36,L_*.13,Wd*.72);ctx.fillStyle=shade(wr?'#2a2522':v.col,1.1);ctx.fillRect(-L_*.21,-Wd*.4,L_*.33,Wd*.8)}
  if(v.type==='police'&&!wr){const on=driven&&Math.floor(vclock*6)%2;ctx.fillStyle=on?'#ff3030':'#802020';ctx.fillRect(-L_*.06,-Wd*.38,L_*.1,Wd*.36);ctx.fillStyle=!on&&driven?'#3060ff':'#203080';ctx.fillRect(-L_*.06,Wd*.02,L_*.1,Wd*.36);ctx.fillStyle='#1a1a1a';ctx.fillRect(-L_*.44,-Wd*.5,L_*.5,Wd*.1);ctx.fillRect(-L_*.44,Wd*.4,L_*.5,Wd*.1)}
  if(!wr){ctx.fillStyle=driven?'#fff6c8':'#b8b098';ctx.fillRect(L_/2-1,-Wd/2+.6,1,1.4);ctx.fillRect(L_/2-1,Wd/2-2,1,1.4);
    ctx.fillStyle=v.braking&&driven?'#ff2a2a':'#7a1a1a';ctx.fillRect(-L_/2,-Wd/2+.6,.8,1.3);ctx.fillRect(-L_/2,Wd/2-1.9,.8,1.3);
    if(v.alarmT>0&&Math.floor(vclock*4)%2){ctx.fillStyle='#ffa020';ctx.fillRect(L_/2-1.2,-Wd/2,1.2,1.2);ctx.fillRect(L_/2-1.2,Wd/2-1.2,1.2,1.2);ctx.fillRect(-L_/2,-Wd/2,1.2,1.2);ctx.fillRect(-L_/2,Wd/2-1.2,1.2,1.2)}
    if(v.cond<50){ctx.strokeStyle='rgba(0,0,0,.5)';ctx.lineWidth=.4;ctx.beginPath();ctx.moveTo(-L_*.3,-Wd*.3);ctx.lineTo(-L_*.1,-Wd*.1);ctx.moveTo(L_*.2,Wd*.3);ctx.lineTo(L_*.35,Wd*.1);ctx.stroke()}}
  else{ctx.fillStyle='rgba(255,120,30,.25)';ctx.fillRect(-L_*.3,-Wd*.3,L_*.6,Wd*.6)}
  ctx.restore();
}
function rr(x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath()}
function drawField(f,ppt){
  const x0=f.x*TILE,y0=f.y*TILE;
  ctx.strokeStyle='#6a5030';ctx.lineWidth=.8;ctx.strokeRect(x0-1.2,y0-1.2,f.w*TILE+2.4,f.h*TILE+2.4);
  if(ppt>12){ctx.fillStyle='#6a5030';for(let k=0;k<=f.w;k+=2){ctx.fillRect(x0+k*TILE-1.6,y0-2,1.2,1.6);ctx.fillRect(x0+k*TILE-1.6,y0+f.h*TILE+.4,1.2,1.6)}}
  if(!f.crop)return;const g=f.g;
  const leaf=g>=1?(f.crop==='potato'?'#5a7a3a':f.crop==='corn'?'#9aa848':'#d8b85a'):mix('#3f7a30','#6a9a3a',g);
  if(ppt<12){ctx.fillStyle=leaf;ctx.globalAlpha=.2+g*.6;ctx.fillRect(x0,y0,f.w*TILE,f.h*TILE);ctx.globalAlpha=1;return}
  const r=.6+g*2.4;
  for(let ty=0;ty<f.h;ty++)for(let tx=0;tx<f.w;tx++)for(let k=0;k<2;k++){const px=x0+tx*TILE+2+k*4,py=y0+ty*TILE+(k?5.5:2)+hash(tx+f.seed,ty)*.6;
    if(f.crop==='wheat'){ctx.strokeStyle=leaf;ctx.lineWidth=.6;ctx.beginPath();ctx.moveTo(px,py+r);ctx.lineTo(px,py-r);ctx.moveTo(px-r*.4,py+r);ctx.lineTo(px+r*.3,py-r*.7);ctx.stroke()}
    else{ctx.fillStyle=leaf;ctx.beginPath();ctx.arc(px,py,r*.65,0,7);ctx.fill();if(f.crop==='corn'&&g>.6){ctx.fillStyle=g>=1?'#e8c84a':'#c8c060';ctx.fillRect(px-.4,py-.9,.8,1.8)}if(f.crop==='potato'&&g>=1){ctx.fillStyle='#8a6a3a';ctx.fillRect(px+.6,py+.3,.9,.7)}}}
}

/* ---------------- display state (live or replay) ---------------- */
let RP={on:false,t:0,speed:6,playing:true};
function syncDisplay(){
  if(RP.on)return replayDisplay();
  for(const a of agents){a.dX=a.x;a.dY=a.y;a.dS=stateCode(a);a.dF=a.face;a.dA=a.anim;a.dG=a.group?a.group.id:-1}
  for(const v of vehicles){v.dX=v.x;v.dY=v.y;v.dAng=v.ang;v.dFl=(v.wrecked?1:0)|(v.driver?2:0)}
}
function frameAt(t){const F=REC.frames;let lo=0,hi=F.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(F[m].t<=t)lo=m;else hi=m-1}return lo}
function replayDisplay(){
  const F=REC.frames;if(!F.length)return;const i=frameAt(RP.t),f0=F[i],f1=F[Math.min(F.length-1,i+1)];const k=f1.t>f0.t?clamp((RP.t-f0.t)/(f1.t-f0.t),0,1):0;
  for(let j=0;j<agents.length;j++){const a=agents[j];const x0=f0.pos[j*2]/20,y0=f0.pos[j*2+1]/20,x1=f1.pos[j*2]/20,y1=f1.pos[j*2+1]/20;const nx=x0+(x1-x0)*k,ny=y0+(y1-y0)*k;
    const mv=Math.hypot(nx-(a.dX??nx),ny-(a.dY??ny));if(mv>.002&&mv<3){a.dF=(a.dF||0)+angNorm(Math.atan2(ny-a.dY,nx-a.dX)-(a.dF||0))*.3;a.dA=(a.dA||0)+mv*3}
    a.dX=nx;a.dY=ny;a.dS=f0.st[j];a.dG=f0.gid[j]}
  for(let j=0;j<vehicles.length;j++){const v=vehicles[j];const x0=f0.vp[j*3]/20,y0=f0.vp[j*3+1]/20,x1=f1.vp[j*3]/20,y1=f1.vp[j*3+1]/20;v.dX=x0+(x1-x0)*k;v.dY=y0+(y1-y0)*k;const a0=f0.vp[j*3+2]/1000,a1=f1.vp[j*3+2]/1000;v.dAng=a0+angNorm(a1-a0)*k;v.dFl=f0.vs[j]}
}

/* ---------------- main render ---------------- */
const rain=Array.from({length:220},()=>({x:Math.random(),y:Math.random(),s:.6+Math.random()*.6}));
function render(fdt){
  if(!W||!buf)return;vclock+=fdt;
  syncDisplay();
  const ft=RP.on?null:(ctrl||(follow&&sel&&sel.kind!=='d'?sel:null));if(ft){cam.x+=(ft.x*TILE-cam.x)*.15;cam.y+=(ft.y*TILE-cam.y)*.15}
  const shx=(Math.random()-.5)*cam.shake,shy=(Math.random()-.5)*cam.shake;
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle='#070a09';ctx.fillRect(0,0,cw,ch);
  ctx.setTransform(dpr*cam.z,0,0,dpr*cam.z,dpr*(cw/2-cam.x*cam.z+shx),dpr*(ch/2-cam.y*cam.z+shy));
  ctx.imageSmoothingEnabled=true;ctx.drawImage(buf,0,0,W*TILE,H*TILE);
  const ppt=cam.z*TILE;const[vx0,vy0]=toWorld(0,0),[vx1,vy1]=toWorld(cw,ch);const vis=(x,y,m=2)=>x>vx0-m&&x<vx1+m&&y>vy0-m&&y<vy1+m;
  if(ppt>6){ctx.fillStyle='rgba(180,220,230,.08)';for(let k=0;k<30;k++){const x=vx0+hash(k,Math.floor(vclock*.5))*(vx1-vx0),y=vy0+hash(Math.floor(vclock*.5),k)*(vy1-vy0);if(getT(x|0,y|0)===T.WATER)ctx.fillRect(x*TILE,y*TILE,3,.6)}}
  for(const f of fields)if(vis(f.x+f.w/2,f.y+f.h/2,f.w))drawField(f,ppt);
  for(const d of FX.decals)if(vis(d.x,d.y)){const s=d.r*TILE*2;ctx.save();ctx.translate(d.x*TILE,d.y*TILE);ctx.rotate(d.rot);ctx.globalAlpha=.85;ctx.drawImage(bloodSprites[d.s],-s/2,-s/2,s,s);ctx.restore()}ctx.globalAlpha=1;
  for(const b of buildings)for(const d of b.doors)if(barHP[d]>0){const x=d%W,y=(d/W)|0;if(!vis(x,y))continue;const hp=clamp(barHP[d]/160,.2,1);ctx.fillStyle='#7a5530';for(let k=0;k<3;k++){ctx.save();ctx.translate(x*TILE+4,y*TILE+4);ctx.rotate((k-1)*.5);ctx.globalAlpha=k/3<hp?1:.25;ctx.fillRect(-5,-1,10,2);ctx.restore()}ctx.globalAlpha=1}
  for(const g of groups)if(g.alive&&g.shelter&&!RP.on){const b=g.shelter,d=b.doors[0],x=(d%W+.5)*TILE,y=(((d/W)|0)+.5)*TILE;ctx.strokeStyle=g.color;ctx.globalAlpha=.55;ctx.lineWidth=Math.max(.6,1.4/cam.z*2);ctx.setLineDash([3,2]);ctx.strokeRect(b.x*TILE-1.5,b.y*TILE-1.5,b.w*TILE+3,b.h*TILE+3);ctx.setLineDash([]);ctx.globalAlpha=1;
    ctx.strokeStyle='#ddd';ctx.lineWidth=.6;ctx.beginPath();ctx.moveTo(x-5,y-2);ctx.lineTo(x-5,y-12);ctx.stroke();ctx.fillStyle=g.color;ctx.beginPath();ctx.moveTo(x-5,y-12);ctx.lineTo(x+1+Math.sin(vclock*3)*.6,y-10.5);ctx.lineTo(x-5,y-9);ctx.fill()}
  for(const p of piles)if(vis(p.x,p.y)){ell(p.x*TILE+.5,p.y*TILE+.8,2,1.3,'rgba(0,0,0,.3)');ctx.fillStyle='#8a7a4a';rr(p.x*TILE-1.6,p.y*TILE-1.4,3.2,2.6,.8);ctx.fill();ctx.fillStyle='#6a5a32';ctx.fillRect(p.x*TILE-.4,p.y*TILE-1.8,.8,.8)}
  for(const a of agents){if((a.dS===5||a.dS===6)&&vis(a.dX,a.dY))drawCorpse(a,a.dX*TILE,a.dY*TILE,a.dS,ppt)}
  const ents=[];for(const a of agents)if(a.dS<5&&vis(a.dX,a.dY))ents.push(a);for(const v of vehicles)if(vis(v.dX,v.dY,3))ents.push(v);
  ents.sort((p,q)=>p.dY-q.dY);
  for(const e of ents){if(e.seats!==undefined||e.type&&VT[e.type]){drawCar(e,e.dX*TILE,e.dY*TILE,e.dAng,e.dFl);continue}
    const px=e.dX*TILE,py=e.dY*TILE;
    if(e.dG>=0&&groups[e.dG]&&ppt>9){ctx.strokeStyle=groups[e.dG].color;ctx.lineWidth=.8;ctx.globalAlpha=.85;ctx.beginPath();ctx.ellipse(px+.4,py+1.4,4.4,3,0,0,7);ctx.stroke();ctx.globalAlpha=1}
    if(e.dS===2&&reveal){ctx.fillStyle='rgba(224,96,154,.25)';ctx.beginPath();ctx.arc(px,py,5,0,7);ctx.fill()}
    if(!RP.on&&e.hostileT>0){ctx.strokeStyle='#ff4a3a';ctx.lineWidth=.7;ctx.beginPath();ctx.arc(px,py,5.2,0,7);ctx.stroke()}
    drawPerson(e,px,py,e.dS,ppt)}
  for(const s of FX.swings){const a=s.a;ctx.strokeStyle='rgba(255,255,255,'+s.t*3+')';ctx.lineWidth=.8;ctx.beginPath();ctx.arc(a.x*TILE,a.y*TILE,6,s.ang-1,s.ang+1);ctx.stroke()}
  for(const t of tracers){ctx.strokeStyle=t.hit?'rgba(255,230,160,'+(t.t*5)+')':'rgba(255,255,255,'+(t.t*3)+')';ctx.lineWidth=.6;ctx.beginPath();ctx.moveTo(t.x1*TILE,t.y1*TILE);ctx.lineTo(t.x2*TILE,t.y2*TILE);ctx.stroke()}
  if(RP.on){const f=REC.frames[frameAt(RP.t)];if(f&&f.sh)for(const s of f.sh){ctx.strokeStyle='rgba(255,230,160,.7)';ctx.lineWidth=.6;ctx.beginPath();ctx.moveTo(s[0]*TILE,s[1]*TILE);ctx.lineTo(s[2]*TILE,s[3]*TILE);ctx.stroke()}}
  for(const m of FX.muzz){ctx.save();ctx.translate(m.x*TILE,m.y*TILE);ctx.rotate(m.ang);ctx.fillStyle='rgba(255,240,170,.95)';ctx.beginPath();const s=m.big?1.5:1;ctx.moveTo(0,-1.2*s);ctx.lineTo(4.5*s,0);ctx.lineTo(0,1.2*s);ctx.lineTo(1.2*s,0);ctx.fill();ell(0,0,1.4*s,1.4*s,'rgba(255,200,90,.8)');ctx.restore()}
  for(const p of FX.parts){const al=p.l/p.m;let col;switch(p.k){case'blood':col='rgba(150,10,15,'+al+')';break;case'spark':col='rgba(255,220,120,'+al+')';break;case'dust':col='rgba(150,135,110,'+al*.35+')';break;case'smoke':col='rgba(60,60,60,'+al*.45+')';break;case'fire':col='rgba(255,'+Math.round(120+al*100)+',40,'+al+')';break;default:col='rgba(40,35,30,'+al+')'}
    ctx.fillStyle=col;ctx.beginPath();ctx.arc(p.x*TILE,p.y*TILE,p.r*TILE*(p.k==='smoke'?1.5:1),0,7);ctx.fill()}
  for(const b of FX.booms){ell(b.x*TILE,b.y*TILE,(1-b.t/.6)*30+4,(1-b.t/.6)*30+4,'rgba(255,170,60,'+b.t+')')}
  if(sel&&!RP.on||sel&&RP.on){const px=sel.dX*TILE,py=sel.dY*TILE;ctx.strokeStyle='#fff';ctx.lineWidth=.9;ctx.setLineDash([2.5,2]);ctx.lineDashOffset=-vclock*6;ctx.beginPath();ctx.arc(px,py,6.5,0,7);ctx.stroke();ctx.setLineDash([]);
    if(!RP.on&&sel.path&&sel.kind!=='d'&&sel.path.length>sel.pathI){ctx.strokeStyle='rgba(255,255,255,.3)';ctx.lineWidth=.6;ctx.beginPath();ctx.moveTo(px,py);for(let k=sel.pathI;k<sel.path.length;k++){const n=sel.path[k];ctx.lineTo((n%W+.5)*TILE,(((n/W)|0)+.5)*TILE)}ctx.stroke()}}
  if(ctrl&&!RP.on){const px=ctrl.x*TILE,py=ctrl.y*TILE,pu=1+Math.sin(vclock*5)*.6;ctx.strokeStyle='#ffd28a';ctx.lineWidth=1;ctx.beginPath();ctx.arc(px,py,(ctrl.veh?13:7)+pu,0,7);ctx.stroke();if(ctrl.gun&&!ctrl.veh){ctx.strokeStyle='rgba(255,210,138,.12)';ctx.setLineDash([4,4]);ctx.beginPath();ctx.arc(px,py,ctrl.gun.range*TILE,0,7);ctx.stroke();ctx.setLineDash([])}}
  for(const p of FX.pings){const r=(1.5-p.t)*30;ctx.strokeStyle=p.col;ctx.globalAlpha=p.t/1.5;ctx.lineWidth=1.2;ctx.beginPath();ctx.arc(p.x*TILE,p.y*TILE,r,0,7);ctx.stroke();ctx.globalAlpha=1}
  /* ---------- screen space ---------- */
  ctx.setTransform(dpr,0,0,dpr,0,0);
  const dk=RP.on?darknessAt(RP.t):darkness();const wk=RP.on?(REC.frames[frameAt(RP.t)]||{}).w:weather.k;
  if(wk==='overcast'||wk==='rain'){ctx.fillStyle='rgba(25,35,48,'+(wk==='rain'?.18:.12)+')';ctx.fillRect(0,0,cw,ch)}
  const h=RP.on?((startMin+RP.t*MPS)/60)%24:hour();if((h>=17&&h<20)||(h>=5&&h<7.5)){ctx.fillStyle='rgba(255,120,50,.07)';ctx.fillRect(0,0,cw,ch)}
  if(dk>.02)drawLighting(dk,vis);
  if(wk==='rain'){ctx.strokeStyle='rgba(170,190,210,.35)';ctx.lineWidth=1;ctx.beginPath();for(const d of rain){d.y+=fdt*d.s*2.2;d.x+=fdt*d.s*.35;if(d.y>1){d.y-=1;d.x=Math.random()}if(d.x>1)d.x-=1;const x=d.x*cw,y=d.y*ch;ctx.moveTo(x,y);ctx.lineTo(x-3,y-14*d.s)}ctx.stroke()}
  if(wk==='fog'){ctx.fillStyle='rgba(170,180,190,.16)';ctx.fillRect(0,0,cw,ch);for(let k=0;k<5;k++){const x=((hash(k,1)*cw+vclock*12*(k+1))%(cw+400))-200,y=hash(1,k)*ch;const g=ctx.createRadialGradient(x,y,10,x,y,300);g.addColorStop(0,'rgba(200,205,210,.18)');g.addColorStop(1,'rgba(200,205,210,0)');ctx.fillStyle=g;ctx.fillRect(x-300,y-300,600,600)}}
  ctx.textAlign='center';ctx.textBaseline='middle';
  if(showLabels||cam.z>2.4){ctx.font='600 12px "Barlow Condensed",sans-serif';
    for(const b of buildings){if(b.type==='house'&&cam.z<3.2)continue;const[sx,sy]=toScreen(b.x+b.w/2,b.y+.4);if(sx<-80||sy<-20||sx>cw+80||sy>ch+20)continue;const tw=ctx.measureText(b.name).width;ctx.fillStyle='rgba(0,0,0,.6)';ctx.fillRect(sx-tw/2-4,sy-8,tw+8,16);ctx.fillStyle='#ebe6d8';ctx.fillText(b.name,sx,sy)}
    if(cam.z>3.4){ctx.font='500 11px Barlow,sans-serif';for(const a of agents){if(a.dS>4)continue;const[sx,sy]=toScreen(a.dX,a.dY);if(sx<0||sy<0||sx>cw||sy>ch)continue;ctx.fillStyle='rgba(0,0,0,.6)';ctx.fillText(a.first,sx+1,sy-ppt*.75+1);ctx.fillStyle=a.dS===4?'#c6e48b':'#ebe6d8';ctx.fillText(a.first,sx,sy-ppt*.75)}}}
  if(!RP.on&&cam.z>1.2){ctx.font='600 12px Barlow,sans-serif';for(const b of FX.bubbles){const a=b.a;if(a.kind==='d'||a.veh)continue;const[sx,sy]=toScreen(a.x,a.y);if(sx<0||sy<0||sx>cw||sy>ch)continue;const tw=Math.min(220,ctx.measureText(b.text).width)+14,y=sy-ppt*.9-18,al=Math.min(1,b.t*2);ctx.globalAlpha=al;ctx.fillStyle=a.kind==='z'?'#c8dca0':'#f2eee2';ctx.beginPath();ctx.roundRect?ctx.roundRect(sx-tw/2,y-11,tw,22,8):ctx.rect(sx-tw/2,y-11,tw,22);ctx.fill();ctx.beginPath();ctx.moveTo(sx-4,y+10);ctx.lineTo(sx,y+16);ctx.lineTo(sx+4,y+10);ctx.fill();ctx.fillStyle='#16201c';ctx.fillText(b.text,sx,y+.5,210);ctx.globalAlpha=1}}
  ctx.font='700 13px "Barlow Condensed",sans-serif';if(cam.z>1.8)for(const f of FX.floats){const[sx,sy]=toScreen(f.x,f.y);ctx.globalAlpha=Math.min(1,f.t);ctx.strokeStyle='rgba(0,0,0,.8)';ctx.lineWidth=3;ctx.strokeText(f.text,sx,sy);ctx.fillStyle=f.col;ctx.fillText(f.text,sx,sy);ctx.globalAlpha=1}
}
function drawLighting(dk,vis){
  const L=lctx,s=.5;L.globalCompositeOperation='source-over';L.clearRect(0,0,lightCv.width,lightCv.height);L.fillStyle='rgba(3,6,20,'+dk+')';L.fillRect(0,0,lightCv.width,lightCv.height);L.globalCompositeOperation='destination-out';
  const ppt=cam.z*TILE*s;
  const rad=(wx,wy,r,a)=>{const[sx,sy]=toScreen(wx,wy);const X=sx*s,Y=sy*s,Rr=r*ppt;if(X<-Rr||Y<-Rr||X>lightCv.width+Rr||Y>lightCv.height+Rr)return;const g=L.createRadialGradient(X,Y,0,X,Y,Rr);g.addColorStop(0,'rgba(0,0,0,'+a+')');g.addColorStop(1,'rgba(0,0,0,0)');L.fillStyle=g;L.fillRect(X-Rr,Y-Rr,Rr*2,Rr*2)};
  const cone=(wx,wy,ang,len,spread,a)=>{const[sx,sy]=toScreen(wx,wy);const X=sx*s,Y=sy*s,Rr=len*ppt;if(X<-Rr||Y<-Rr||X>lightCv.width+Rr||Y>lightCv.height+Rr)return;const g=L.createRadialGradient(X,Y,0,X,Y,Rr);g.addColorStop(0,'rgba(0,0,0,'+a+')');g.addColorStop(1,'rgba(0,0,0,0)');L.fillStyle=g;L.beginPath();L.moveTo(X,Y);L.arc(X,Y,Rr,ang-spread,ang+spread);L.closePath();L.fill()};
  if(!RP.on)for(const g of groups)if(g.alive&&g.shelter){const b=g.shelter;rad(b.x+b.w/2,b.y+b.h/2,Math.max(b.w,b.h)*.7,.75+Math.sin(vclock*7+b.id)*.04)}
  let n=0;for(const a of agents){if(n>140)break;if((a.dS===1||a.dS===2||a.dS===3)&&vis(a.dX,a.dY,8)){n++;rad(a.dX,a.dY,1.8,.55);if(!bldAt(a.dX,a.dY))cone(a.dX,a.dY,a.dF||0,7,.42,.8)}}
  for(const v of vehicles)if((v.dFl&2)&&!(v.dFl&1)&&vis(v.dX,v.dY,12)){const c=Math.cos(v.dAng),sn=Math.sin(v.dAng);cone(v.dX+c*.9,v.dY+sn*.9,v.dAng,12,.38,.9)}
  if(!RP.on){for(const v of vehicles)if(v.burnT>0&&vis(v.x,v.y,8))rad(v.x,v.y,5+Math.random(),.85);for(const m of FX.muzz)rad(m.x,m.y,7,.9);for(const b of FX.booms)rad(b.x,b.y,14,b.t*1.5)}
  ctx.drawImage(lightCv,0,0,cw,ch);
  if(!RP.on){ctx.globalCompositeOperation='lighter';for(const v of vehicles)if(v.burnT>0&&vis(v.x,v.y,8)){const[sx,sy]=toScreen(v.x,v.y),r=TILE*cam.z*4;const g=ctx.createRadialGradient(sx,sy,0,sx,sy,r);g.addColorStop(0,'rgba(255,120,40,.35)');g.addColorStop(1,'rgba(255,120,40,0)');ctx.fillStyle=g;ctx.fillRect(sx-r,sy-r,r*2,r*2)}
    for(const m of FX.muzz){const[sx,sy]=toScreen(m.x,m.y),r=TILE*cam.z*3;const g=ctx.createRadialGradient(sx,sy,0,sx,sy,r);g.addColorStop(0,'rgba(255,200,100,.4)');g.addColorStop(1,'rgba(255,200,100,0)');ctx.fillStyle=g;ctx.fillRect(sx-r,sy-r,r*2,r*2)}
    ctx.globalCompositeOperation='source-over'}
}
const bldAt=(x,y)=>bldMap[(y|0)*W+(x|0)]>=0;

/* ---------------- minimap ---------------- */
const mini=document.getElementById('mini'),mctx=mini.getContext('2d');let miniBase=null,miniDirty=true,miniT=0;
function miniSize(){const w=Math.min(220,Math.max(150,cw*.2));mini.width=Math.round(w*dpr);mini.height=Math.round(w*H/W*dpr);mini.style.width=w+'px';mini.style.height=(w*H/W)+'px'}
function drawMini(){
  if(!W||!buf||mini.offsetParent===null)return;
  if(miniDirty||!miniBase){miniSize();miniBase=document.createElement('canvas');miniBase.width=mini.width;miniBase.height=mini.height;const g=miniBase.getContext('2d');g.imageSmoothingEnabled=true;g.drawImage(buf,0,0,miniBase.width,miniBase.height);g.fillStyle='rgba(0,0,0,.35)';g.fillRect(0,0,miniBase.width,miniBase.height);miniDirty=false}
  const m=mctx,sx=mini.width/W,sy=mini.height/H;m.drawImage(miniBase,0,0);
  if(!RP.on)for(const g of groups)if(g.alive&&g.shelter){const b=g.shelter;m.strokeStyle=g.color;m.lineWidth=1.5*dpr;m.strokeRect(b.x*sx,b.y*sy,b.w*sx,b.h*sy)}
  const d=Math.max(1.2,1.4*dpr);
  for(const a of agents){if(a.dS===4){m.fillStyle='#9ccc3c'}else if(a.dS<4){m.fillStyle=a.dS===0?'#c8c2b2':'#5cc8e8'}else continue;m.fillRect(a.dX*sx-d/2,a.dY*sy-d/2,d,d)}
  for(const v of vehicles){m.fillStyle=v.dFl&1?'#5a3a30':v.dFl&2?'#ffd28a':'#bbbbbb';m.fillRect(v.dX*sx-d*.75,v.dY*sy-d*.75,d*1.5,d*1.5)}
  if(ctrl){m.strokeStyle='#ffd28a';m.lineWidth=1.5*dpr;m.beginPath();m.arc(ctrl.x*sx,ctrl.y*sy,4*dpr,0,7);m.stroke()}
  for(const p of FX.pings){m.strokeStyle=p.col;m.globalAlpha=p.t/1.5;m.beginPath();m.arc(p.x*sx,p.y*sy,(1.5-p.t)*10*dpr,0,7);m.stroke();m.globalAlpha=1}
  const[a0,b0]=toWorld(0,0),[a1,b1]=toWorld(cw,ch);m.strokeStyle='rgba(255,255,255,.85)';m.lineWidth=1*dpr;m.strokeRect(a0*sx,b0*sy,(a1-a0)*sx,(b1-b0)*sy);
}
let miniDrag=false;
function miniJump(e){const r=mini.getBoundingClientRect();cam.x=(e.clientX-r.left)/r.width*W*TILE;cam.y=(e.clientY-r.top)/r.height*H*TILE;follow=false}
mini.addEventListener('pointerdown',e=>{miniDrag=true;mini.setPointerCapture(e.pointerId);miniJump(e);e.stopPropagation()});
mini.addEventListener('pointermove',e=>{if(miniDrag)miniJump(e)});mini.addEventListener('pointerup',()=>miniDrag=false);

/* ---------------- audio ---------------- */
const AU={c:null,m:null,on:true,vol:.55,last:{},nb:null,rainG:null,
  init(){if(this.c)return;try{const C=window.AudioContext||window.webkitAudioContext;this.c=new C();this.m=this.c.createGain();this.m.gain.value=this.on?this.vol:0;this.m.connect(this.c.destination);
    const n=this.c.sampleRate*2,b=this.c.createBuffer(1,n,this.c.sampleRate),d=b.getChannelData(0);for(let i=0;i<n;i++)d[i]=Math.random()*2-1;this.nb=b;
    const w=this.src(true),lp=this.c.createBiquadFilter();lp.type='lowpass';lp.frequency.value=320;const g=this.c.createGain();g.gain.value=.05;w.connect(lp).connect(g).connect(this.m);w.start();
    const r=this.src(true),hp=this.c.createBiquadFilter();hp.type='highpass';hp.frequency.value=1800;this.rainG=this.c.createGain();this.rainG.gain.value=0;r.connect(hp).connect(this.rainG).connect(this.m);r.start()}catch(e){this.c=null}},
  src(loop){const s=this.c.createBufferSource();s.buffer=this.nb;s.loop=!!loop;return s},
  setOn(v){this.on=v;if(this.m)this.m.gain.value=v?this.vol:0},
  out(vol,pan){const g=this.c.createGain();g.gain.value=vol;if(this.c.createStereoPanner){const p=this.c.createStereoPanner();p.pan.value=pan;g.connect(p).connect(this.m)}else g.connect(this.m);return g},
  env(g,t,a,pk,d){g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(pk,t+a);g.gain.exponentialRampToValueAtTime(.0001,t+a+d)},
  play(name,x,y){if(!this.c||!this.on||this.c.state!=='running')return;const t=this.c.currentTime;const lm={gun:.05,shotgun:.08,groan:.3,scream:.6,hit:.06,bite:.2,thud:.08,bang:.18,crash:.25,explode:.5,horn:.4,alarm:.45,chime:.2,engine:.5}[name]||.1;
    if(t-(this.last[name]||0)<lm)return;let vol=1,pan=0;if(x!==undefined){const cx=cam.x/TILE,cy=cam.y/TILE,half=cw/cam.z/TILE/2,d=Math.hypot(x-cx,y-cy);vol=clamp(1-d/(half*1.7+6),0,1)*clamp(.3+cam.z/5,.3,1);pan=clamp((x-cx)/(half+1),-1,1)*.8;if(vol<.04)return}
    this.last[name]=t;const o=this.out(vol,pan);this['s_'+name]&&this['s_'+name](t,o)},
  nz(t,o,dur,f0,f1,pk,type){const s=this.src(),f=this.c.createBiquadFilter();f.type=type||'lowpass';f.frequency.setValueAtTime(f0,t);f.frequency.exponentialRampToValueAtTime(f1,t+dur);const g=this.c.createGain();this.env(g,t,.004,pk,dur);s.connect(f).connect(g).connect(o);s.start(t,Math.random());s.stop(t+dur+.05)},
  osc(t,o,type,f0,f1,dur,pk,a){const s=this.c.createOscillator();s.type=type;s.frequency.setValueAtTime(f0,t);s.frequency.exponentialRampToValueAtTime(f1,t+dur);const g=this.c.createGain();this.env(g,t,a||.005,pk,dur);s.connect(g).connect(o);s.start(t);s.stop(t+dur+.05);return s},
  s_gun(t,o){this.nz(t,o,.22,4000,300,.5);this.osc(t,o,'sine',160,45,.12,.45)},
  s_shotgun(t,o){this.nz(t,o,.4,3000,150,.7);this.osc(t,o,'sine',120,35,.2,.55)},
  s_groan(t,o){const s=this.c.createOscillator();s.type='sawtooth';s.frequency.value=55+Math.random()*45;const l=this.c.createOscillator();l.frequency.value=4+Math.random()*3;const lg=this.c.createGain();lg.gain.value=7;l.connect(lg).connect(s.frequency);const f=this.c.createBiquadFilter();f.type='lowpass';f.frequency.value=380;f.Q.value=7;const g=this.c.createGain();this.env(g,t,.18,.22,.8);s.connect(f).connect(g).connect(o);s.start(t);l.start(t);s.stop(t+1.1);l.stop(t+1.1)},
  s_scream(t,o){const s=this.osc(t,o,'triangle',650+Math.random()*200,480,.55,.07,.05);s.frequency.linearRampToValueAtTime(1100,t+.15)},
  s_hit(t,o){this.nz(t,o,.08,1200,300,.35)},
  s_bite(t,o){this.nz(t,o,.16,1800,500,.3,'bandpass');this.osc(t,o,'sine',140,60,.1,.2)},
  s_thud(t,o){this.osc(t,o,'sine',95,38,.2,.4);this.nz(t,o,.12,400,120,.25)},
  s_bang(t,o){this.osc(t,o,'square',70,40,.15,.12);this.nz(t,o,.18,600,150,.35)},
  s_crash(t,o){this.nz(t,o,.55,2000,180,.6);this.osc(t,o,'square',320,140,.15,.08)},
  s_explode(t,o){this.nz(t,o,1.4,900,50,.9);this.osc(t,o,'sine',70,22,1,.6)},
  s_horn(t,o){this.osc(t,o,'square',392,390,.45,.06,.02);this.osc(t,o,'square',494,492,.45,.06,.02)},
  s_alarm(t,o){this.osc(t,o,'square',880,870,.18,.05,.01);this.osc(t+.22,o,'square',660,650,.18,.05,.01)},
  s_chime(t,o){this.osc(t,o,'sine',880,878,.5,.1);this.osc(t+.08,o,'sine',1320,1318,.5,.08)},
  s_engine(t,o){this.osc(t,o,'sawtooth',45,130,.6,.08,.05)},
  tick(){if(!this.c||!this.on)return;if(this.rainG)this.rainG.gain.value=weather&&weather.k==='rain'&&!RP.on?.05:0;
    if(darkness()>.4&&(!weather||weather.k!=='rain')&&Math.random()<.02&&this.c.state==='running'){const t=this.c.currentTime,o=this.out(.012,Math.random()*1.6-.8);for(let k=0;k<3;k++)this.osc(t+k*.06,o,'sine',4300,4250,.03,1)}}
};
V.sfx=(n,x,y)=>AU.play(n,x,y);
