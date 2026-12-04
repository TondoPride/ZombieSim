'use strict';
/* =====================================================================
   OUTBREAK.SIM — simulation engine
   world, people, zombies, vehicles, farming, groups & diplomacy,
   weather, replay recording and save serialization
   ===================================================================== */
const TILE=8;
const T={GRASS:0,ROAD:1,FLOOR:2,WALL:3,DOOR:4,FARM:5,WATER:6,TREE:7};
const RNG={s:1,next(){let a=this.s=(this.s+0x6D2B79F5)|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296},seed(str){this.s=Array.from(String(str)).reduce((h,c)=>Math.imul(h^c.charCodeAt(0),16777619),2166136261)|0}};
const R=()=>RNG.next(),RI=(a,b)=>a+Math.floor(R()*(b-a+1)),RF=(a,b)=>a+R()*(b-a),pick=a=>a[Math.floor(R()*a.length)];
const clamp=(v,a,b)=>v<a?a:v>b?b:v,dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const angNorm=a=>{while(a>Math.PI)a-=2*Math.PI;while(a<-Math.PI)a+=2*Math.PI;return a};
/* visual/audio hooks — replaced by view.js */
const V={blood(){},muzzle(){},swing(){},float(){},say(){},sfx(){},banner(){},dust(){},explode(){},offer(){},toast(){},tilesChanged(){},hit(){}};

/* ---------------- world state ---------------- */
let CFG,W,H,tiles,bldMap,barHP,carOK,buildings,fields,vehicles,agents,groups,piles,events,timeline,simT,startMin,
    broadcastDone,ended,ctrl=null,sel=null,tracers,noises,popInit,peakZ,pathBudget,lastSample,awareTotal,weather,lastDay,GS;
const MPS=2, HOUR=60/MPS;   /* 2 game minutes per sim second; 30 sim seconds per game hour */
const REC={frames:[],interval:2,last:-1e9,cap:1600};

/* ---------------- definitions ---------------- */
const L=(f,m,a,t,g,w,fu)=>()=>({food:RI(...f),meds:RI(...m),ammo:RI(...a),mats:RI(...t),guns:RI(...g),melee:RI(...w),fuel:fu?RI(...fu):0});
const BT={
 house:{n:'House',floor:'wood',wall:'#6e4b3a',loot:()=>({food:RI(4,10),meds:R()<.4?1:0,ammo:R()<.15?RI(4,12):0,mats:RI(0,2),guns:R()<.07?1:0,melee:R()<.35?1:0,fuel:R()<.2?RI(2,6):0})},
 apart:{n:'Apartments',floor:'carpet',wall:'#6a5a52',loot:L([8,20],[0,3],[0,12],[0,4],[0,1],[0,2])},
 police:{n:'Police Station',floor:'tile',wall:'#5d6470',loot:L([4,10],[2,6],[80,160],[0,4],[6,12],[2,5],[0,10])},
 clinic:{n:'Clinic',floor:'tileW',wall:'#8a8680',loot:L([2,6],[15,30],[0,0],[0,2],[0,0],[0,1])},
 hospital:{n:'Hospital',floor:'tileW',wall:'#8a8680',loot:L([10,25],[40,80],[0,10],[2,6],[0,1],[1,3])},
 store:{n:'General Store',floor:'tile',wall:'#7a6450',loot:L([40,70],[4,10],[0,20],[2,6],[0,0],[1,3])},
 market:{n:'Supermarket',floor:'tile',wall:'#7a7468',loot:L([80,140],[6,14],[0,0],[2,8],[0,0],[1,4])},
 gun:{n:'Gun Shop',floor:'wood',wall:'#5a4a40',loot:L([0,3],[0,2],[120,260],[0,3],[8,16],[2,5])},
 hardware:{n:'Hardware Store',floor:'concrete',wall:'#7a6a50',loot:L([0,3],[0,2],[0,0],[40,80],[0,0],[6,12],[5,20])},
 warehouse:{n:'Warehouse',floor:'concrete',wall:'#6a6660',loot:L([10,30],[0,4],[0,0],[50,100],[0,0],[2,6],[0,25])},
 school:{n:'School',floor:'tile',wall:'#7a5444',loot:L([15,30],[3,6],[0,0],[4,10],[0,0],[0,2])},
 church:{n:'Church',floor:'wood',wall:'#8a8478',loot:L([8,20],[1,3],[0,0],[1,4],[0,0],[0,1])},
 diner:{n:'Diner',floor:'checker',wall:'#7a5a4a',loot:L([25,45],[0,2],[0,0],[0,2],[0,0],[1,3])},
 gas:{n:'Gas Station',floor:'tile',wall:'#6a6e70',loot:L([10,20],[0,2],[0,0],[6,14],[0,0],[0,2],[150,320])},
 barn:{n:'Barn',floor:'hay',wall:'#7a3a2a',loot:L([10,25],[0,2],[0,20],[8,16],[0,1],[2,4],[10,30])},
 office:{n:'Office Tower',floor:'carpet',wall:'#5c6670',loot:L([6,15],[2,5],[0,0],[2,6],[0,0],[0,1])},
 mall:{n:'Mall',floor:'tile',wall:'#6a6a74',loot:L([50,90],[8,16],[0,60],[10,20],[0,3],[4,8])},
 fire:{n:'Fire Station',floor:'concrete',wall:'#7a3a32',loot:L([6,12],[8,14],[0,0],[6,12],[0,0],[6,10],[20,40])},
};
const GUNS={pistol:{n:'Pistol',dmg:40,range:10,cd:.8},shotgun:{n:'Shotgun',dmg:75,range:6,cd:1.4},rifle:{n:'Hunting Rifle',dmg:85,range:16,cd:1.6},ar:{n:'AR-15',dmg:45,range:13,cd:.45}};
const MELEE={bat:{n:'Baseball Bat',dmg:18},machete:{n:'Machete',dmg:26},crowbar:{n:'Crowbar',dmg:20},axe:{n:'Fire Axe',dmg:30},knife:{n:'Kitchen Knife',dmg:13},hammer:{n:'Hammer',dmg:15},wrench:{n:'Pipe Wrench',dmg:16},golf:{n:'Golf Club',dmg:14}};
const GUN_BY={police:['pistol','pistol','shotgun','ar'],gun:['pistol','shotgun','rifle','ar'],house:['pistol','shotgun','rifle'],apart:['pistol'],barn:['rifle','shotgun'],mall:['pistol','shotgun']};
const MEL_BY={hardware:['hammer','crowbar','machete','axe'],fire:['axe','crowbar'],warehouse:['crowbar','wrench'],gas:['wrench','crowbar'],diner:['knife'],police:['bat'],house:['bat','knife','golf','hammer'],apart:['knife','bat'],barn:['machete','axe','hammer'],mall:['bat','golf','machete'],store:['knife','bat'],market:['knife'],hospital:['knife'],gun:['machete','knife']};
const VT={
 sedan:{n:'Sedan',seats:4,tank:40,spd:9,len:1.75,wid:.9,cols:['#8a2b2b','#2b4a8a','#c9c3b5','#3a3a3a','#4a6b3a','#b8862b','#6a6a70']},
 pickup:{n:'Pickup Truck',seats:3,tank:60,spd:8,len:1.95,wid:1,cols:['#5a3d2b','#2d4d3a','#8a8a8a','#7a1f1f','#1f3a5a']},
 van:{n:'Van',seats:7,tank:55,spd:7,len:2.1,wid:1.05,cols:['#d8d4c8','#3c4c5c','#5a4a3a']},
 police:{n:'Police Cruiser',seats:4,tank:50,spd:10.5,len:1.85,wid:.92,cols:['#e8e8e8']},
 ambulance:{n:'Ambulance',seats:5,tank:60,spd:8.5,len:2.15,wid:1.05,cols:['#f0f0f0']},
};
const CROPS={corn:{n:'Corn',days:2,yld:1.6},wheat:{n:'Wheat',days:1.5,yld:1.25},potato:{n:'Potatoes',days:1,yld:1}};
const FIRST=['James','Mary','Robert','Patricia','John','Jennifer','Michael','Linda','David','Elizabeth','William','Barbara','Richard','Susan','Joseph','Jessica','Thomas','Sarah','Chris','Karen','Daniel','Nancy','Matthew','Lisa','Anthony','Betty','Mark','Sandra','Donald','Ashley','Steven','Kim','Paul','Emily','Andrew','Donna','Josh','Michelle','Kevin','Carol','Brian','Amanda','George','Melissa','Tim','Deborah','Ron','Rebecca','Jason','Laura','Ed','Rachel','Jeff','Maria','Ryan','Nicole','Jacob','Dana','Gary','Megan','Eric','Ruth','Jon','Tasha','Luis','Ana','Omar','Leila','Hiro','Mei','Dmitri','Priya','Kwame','Zoe','Mateo','Ivy','Wade','June','Rosa','Gus'];
const LAST=['Smith','Johnson','Williams','Brown','Jones','Garcia','Miller','Davis','Rodriguez','Martinez','Hernandez','Lopez','Wilson','Anderson','Thomas','Taylor','Moore','Jackson','Martin','Lee','Perez','Thompson','White','Harris','Sanchez','Clark','Ramirez','Lewis','Robinson','Walker','Young','Allen','King','Wright','Scott','Torres','Nguyen','Hill','Flores','Green','Adams','Nelson','Baker','Hall','Rivera','Campbell','Mitchell','Carter','Roberts','Kowalski','Novak','Okafor','Patel','Kim','Sato','Ivanova','Becker','Murphy','Reyes','Cole'];
const JOBS=[
 {n:'Police Officer',w:4,wk:['police'],c:'#2d4a7a',b:{firearms:.45,melee:.2,fitness:.15,bravery:.2},kit:a=>{a.gun=GUNS.pistol;a.inv.ammo=RI(15,30)}},
 {n:'Nurse',w:5,wk:['clinic','hospital'],c:'#5fa8a0',b:{firstAid:.5,trust:.1},kit:a=>{a.inv.meds=RI(1,3)}},
 {n:'Doctor',w:2,wk:['hospital','clinic'],c:'#e6e6e6',b:{firstAid:.6},kit:a=>{a.inv.meds=RI(2,4)}},
 {n:'Farmer',w:6,wk:['barn'],c:'#3a5a8a',b:{farming:.55,survival:.2,fitness:.1,firearms:.15,crafting:.1}},
 {n:'Construction Worker',w:6,wk:['hardware','warehouse'],c:'#e08a1e',b:{crafting:.45,fitness:.2,melee:.1},kit:a=>{a.inv.mats=RI(2,4);a.mel=MELEE.hammer}},
 {n:'Mechanic',w:4,wk:['gas','warehouse'],c:'#3d4a5a',b:{crafting:.4,fitness:.1},kit:a=>{a.inv.mats=RI(1,3);a.mel=MELEE.wrench;a.inv.fuel=RI(0,5)}},
 {n:'Hunter',w:3,wk:[],c:'#5a6b3a',b:{firearms:.35,survival:.45,fitness:.1},kit:a=>{a.gun=GUNS.rifle;a.inv.ammo=RI(10,20)}},
 {n:'Army Veteran',w:2,wk:[],c:'#4b5a3a',b:{firearms:.5,melee:.3,fitness:.15,survival:.3,bravery:.3}},
 {n:'Firefighter',w:3,wk:['fire'],c:'#b0352a',b:{fitness:.35,firstAid:.25,bravery:.3,melee:.15},kit:a=>{a.mel=MELEE.axe}},
 {n:'Teacher',w:5,wk:['school'],c:'#8a6aa0',b:{trust:.15,firstAid:.1}},
 {n:'Store Clerk',w:8,wk:['store','market','mall','gun'],c:'#c04a4a',b:{}},
 {n:'Office Worker',w:10,wk:['office'],c:'#4a5a7a',b:{}},
 {n:'Cook',w:4,wk:['diner','market'],c:'#eeeeee',b:{survival:.1,crafting:.1,melee:.05},kit:a=>{a.mel=MELEE.knife}},
 {n:'College Student',w:7,wk:['school'],c:null,b:{fitness:.1},age:[18,23]},
 {n:'Personal Trainer',w:2,wk:['mall','school'],c:'#2ab0a0',b:{fitness:.45,melee:.15}},
 {n:'Pastor',w:1,wk:['church'],c:'#26262a',b:{trust:.3}},
 {n:'Retiree',w:7,wk:[],c:'#9a8a7a',b:{fitness:-.25,farming:.15,trust:.05},age:[65,90]},
 {n:'Unemployed',w:5,wk:[],c:null,b:{}},
];
const SKILLS=[['trust','Trust'],['fitness','Fitness'],['firearms','Firearms'],['melee','Melee'],['crafting','Crafting'],['farming','Farming'],['survival','Survival'],['firstAid','First aid'],['bravery','Bravery']];
const GCOL=['#e2a54a','#c77dff','#ff8fab','#7bdff2','#f4d35e','#80ed99','#ff9f1c','#a0c4ff','#ffadad','#caffbf','#bdb2ff','#ffd6a5'];
const SKIN=['#f1c9a5','#e0ac83','#c68b5f','#a8714a','#8a5a3a','#6b4430','#f5d5b8'];
const HAIR=['#2a1f1a','#4a3020','#7a5030','#c8a060','#1a1a1a','#8a8a8a','#d8d0c0','#a0421f'];
const BRIGHT=['#c94a6a','#4a8ac9','#6ac94a','#c9a44a','#8a4ac9','#4ac9b4','#d06a30','#7a7a8a'];
const LINES={
 odd:['Sir, are you okay?','What is that?','Hey… you need help?','Is he drunk?'],
 scared:['Oh god…','Run!','They\'re coming!','Help me!','Get back!','RUN!'],
 shoot:['Stay down!','Got one!','Reloading!','Behind you!','Eat this!'],
 bitten:['It bit me!','Argh!','No no no…'],
 rob:['Hand it over.','Food. Now.'],
 group:['Stick with me.','We need a plan.','Let\'s find somewhere safe.'],
 trade:['Want to trade?','Deal.','Fair enough.'],
 hostile:['You again!','Back off!','Not one step closer!'],
};

/* ---------------- map generation ---------------- */
function setT(x,y,t){if(x>=0&&y>=0&&x<W&&y<H)tiles[y*W+x]=t}
function getT(x,y){return(x<0||y<0||x>=W||y>=H)?T.WALL:tiles[y*W+x]}
function paint(x,y,w,h,t){for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)setT(i,j,t)}
function free(x,y,w,h){if(x<0||y<0||x+w>W||y+h>H)return false;for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)if(tiles[j*W+i]!==T.GRASS)return false;return true}
function roadDist(x,y,dx,dy){for(let k=1;k<14;k++){const t=getT(x+dx*k,y+dy*k);if(t===T.ROAD)return k;if(t===T.WALL||t===T.FLOOR)return 99}return 50}
function placeB(x,y,w,h,type){
  if(!free(x-1,y-1,w+2,h+2))return null;
  const id=buildings.length;
  for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++){tiles[j*W+i]=(i===x||j===y||i===x+w-1||j===y+h-1)?T.WALL:T.FLOOR;bldMap[j*W+i]=id}
  const mx=x+(w>>1),my=y+(h>>1);
  const sides=[{p:[mx,y],d:roadDist(mx,y,0,-1),o:1},{p:[mx,y+h-1],d:roadDist(mx,y+h-1,0,1),o:0},{p:[x,my],d:roadDist(x,my,-1,0),o:3},{p:[x+w-1,my],d:roadDist(x+w-1,my,1,0),o:2}];
  let bi=0;sides.forEach((s,i)=>{if(s.d<sides[bi].d)bi=i});
  const ds=[sides[bi].p];if(w*h>=100)ds.push(sides[sides[bi].o].p);
  const b={id,type,name:BT[type].n,x,y,w,h,doors:[],loot:BT[type].loot(),searched:false,claim:null,overrun:0};
  for(const[dx,dy]of ds){tiles[dy*W+dx]=T.DOOR;b.doors.push(dy*W+dx)}
  buildings.push(b);return b;
}
function addField(x,y,w,h,name,planted){if(!free(x-1,y-1,w+2,h+2))return null;paint(x,y,w,h,T.FARM);
  const f={id:fields.length,x,y,w,h,name,crop:planted?pick(Object.keys(CROPS)):null,g:planted?RF(.05,.9):0,owner:null,seed:RI(1,1e6)};fields.push(f);return f}
function layGrid(x0,y0,x1,y1,sp,rw){
  const xs=[],ys=[];for(let x=x0;x+rw<=x1;x+=sp+rw)xs.push(x);for(let y=y0;y+rw<=y1;y+=sp+rw)ys.push(y);
  const xe=xs[xs.length-1]+rw,ye=ys[ys.length-1]+rw;
  for(const x of xs)paint(x,ys[0],rw,ye-ys[0],T.ROAD);
  for(const y of ys)paint(xs[0],y,xe-xs[0],rw,T.ROAD);
  const blocks=[];for(let i=0;i<xs.length-1;i++)for(let j=0;j<ys.length-1;j++)blocks.push({x:xs[i]+rw,y:ys[j]+rw,w:sp,h:sp});
  return{blocks,xs,ys};
}
function genTown(ox,oy,w,h,specs){
  const sp=18,rw=2,cx=ox+w/2,cy=oy+h/2;
  const core={x0:ox+16,y0:oy+14,x1:ox+w-16,y1:oy+h-14};
  const g=layGrid(core.x0,core.y0,core.x1,core.y1,sp,rw);
  const midY=g.ys.reduce((a,b)=>Math.abs(b-cy)<Math.abs(a-cy)?b:a),midX=g.xs.reduce((a,b)=>Math.abs(b-cx)<Math.abs(a-cx)?b:a);
  paint(ox,midY,w,rw,T.ROAD);paint(midX,oy,rw,h,T.ROAD);
  g.blocks.sort((a,b)=>Math.hypot(a.x-cx,a.y-cy)-Math.hypot(b.x-cx,b.y-cy));
  const inCore=(x,y,w2,h2)=>x+w2>core.x0-2&&x<core.x1+2&&y+h2>core.y0-2&&y<core.y1+2;
  for(const bk of g.blocks){
    if(specs.length){const[t,bw,bh]=specs.shift();if(placeB(bk.x+((sp-bw)>>1),bk.y+((sp-bh)>>1),bw,bh,t))continue}
    for(let qx=0;qx<2;qx++)for(let qy=0;qy<2;qy++){if(R()<.12)continue;const hw=RI(5,7),hh=RI(4,6);placeB(bk.x+qx*9+1+RI(0,Math.max(0,7-hw)),bk.y+qy*9+1+RI(0,Math.max(0,7-hh)),hw,hh,'house')}
  }
  let farms=0;for(let k=0;k<300&&farms<6;k++){const fw=RI(12,20),fh=RI(8,12),fx=RI(ox+2,ox+w-fw-2),fy=RI(oy+2,oy+h-fh-2);
    if(inCore(fx,fy,fw,fh))continue;
    if(free(fx-1,fy-1,fw+2,fh+10)){addField(fx,fy,fw,fh,'Farm field',true);placeB(fx+RI(0,fw-9),fy+fh+2,RI(8,10),RI(6,7),'barn');farms++}}
  for(let k=0;k<200;k++){const hw=RI(5,7),hh=RI(4,6),x=RI(ox+2,ox+w-10),y=RI(oy+2,oy+h-10);if(inCore(x,y,hw,hh))continue;if(R()<.5)placeB(x,y,hw,hh,'house')}
  for(let k=0;k<50;k++){const pw=RI(8,13),phh=RI(5,8),px=RI(ox+3,ox+w-pw-3),py=RI(oy+3,oy+h-phh-3);if(inCore(px,py,pw,phh)||!free(px-2,py-2,pw+4,phh+4))continue;
    for(let j=0;j<phh;j++)for(let i=0;i<pw;i++){const ex=(i-pw/2+.5)/(pw/2),ey=(j-phh/2+.5)/(phh/2);if(ex*ex+ey*ey<1)setT(px+i,py+j,T.WATER)}break}
  return{midY,right:ox+w};
}
function genCity(ox,oy,w,h,specs){
  const sp=16,rw=2,cx=ox+w/2,cy=oy+h/2;
  const g=layGrid(ox+4,oy+4,ox+w-4,oy+h-4,sp,rw);
  g.blocks.sort((a,b)=>Math.hypot(a.x-cx,a.y-cy)-Math.hypot(b.x-cx,b.y-cy)+RF(-12,12));
  for(const bk of g.blocks){
    if(specs.length){const[t,bw,bh]=specs.shift();if(placeB(bk.x+((sp-bw)>>1),bk.y+((sp-bh)>>1),bw,bh,t))continue}
    const r=R();
    if(r<.09){addField(bk.x+4,bk.y+5,8,5,'Community garden',true);for(let k=0;k<14;k++){const tx=bk.x+RI(1,14),ty=bk.y+RI(1,14);if(free(tx-1,ty-1,3,3))setT(tx,ty,T.TREE)}}
    else if(r<.5)placeB(bk.x+1,bk.y+1,14,14,'apart');
    else if(r<.78){placeB(bk.x+1,bk.y+1,14,6,R()<.6?'apart':'office');placeB(bk.x+1,bk.y+9,14,6,R()<.5?'apart':'office')}
    else placeB(bk.x+1,bk.y+1,14,14,'office');
  }
  return{left:g.xs[0]};
}
const driveable=t=>t===T.GRASS||t===T.ROAD||t===T.FARM;
function computeCarOK(){carOK=new Uint8Array(W*H);for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){const i=y*W+x;carOK[i]=driveable(tiles[i])&&driveable(tiles[i-1])&&driveable(tiles[i+1])&&driveable(tiles[i-W])&&driveable(tiles[i+W])?1:0}}
function genWorld(){
  const m=CFG.map;
  W=m==='town'?150:m==='city'?178:300;H=m==='town'?112:132;
  tiles=new Uint8Array(W*H);bldMap=new Int16Array(W*H).fill(-1);barHP=new Float32Array(W*H);buildings=[];fields=[];vehicles=[];
  const townS=()=>[['police',14,10],['store',14,10],['clinic',12,9],['school',16,12],['hardware',12,9],['gun',9,7],['church',10,10],['diner',10,8],['gas',9,7],['fire',12,9]];
  const cityS=()=>[['hospital',14,14],['police',14,12],['mall',14,14],['market',14,11],['fire',12,10],['gun',10,8],['warehouse',14,12],['hardware',12,10],['gas',10,8],['school',14,12],['clinic',12,10],['diner',10,8],['market',14,11],['church',10,10],['gas',10,8],['warehouse',14,12]];
  if(m==='town')genTown(0,0,W,H,townS());
  else if(m==='city')genCity(0,0,W,H,cityS());
  else{const t=genTown(0,0,140,H,townS());const c=genCity(164,0,136,H,cityS());paint(t.right,t.midY,c.left-t.right+2,2,T.ROAD);
    for(let k=0;k<60;k++){const fw=RI(10,16),fh=RI(7,10),fx=RI(141,163-fw),fy=RI(3,H-fh-12);if(free(fx-1,fy-1,fw+2,fh+10)){addField(fx,fy,fw,fh,'Farm field',true);placeB(fx+1,fy+fh+2,8,6,'barn')}}}
  for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){if(tiles[y*W+x]!==T.GRASS)continue;let ok=true;for(let j=-1;j<=1&&ok;j++)for(let i=-1;i<=1;i++){const t=tiles[(y+j)*W+x+i];if(t!==T.GRASS&&t!==T.TREE){ok=false;break}}if(ok&&R()<.035)tiles[y*W+x]=T.TREE}
  computeCarOK();spawnVehicles();
}
function carSpotNear(x,y,r){for(let k=0;k<60;k++){const tx=Math.round(x+RF(-r,r)),ty=Math.round(y+RF(-r,r));if(tx<1||ty<1||tx>=W-1||ty>=H-1)continue;if(carOK[ty*W+tx]&&!vehicles.some(v=>Math.hypot(v.x-tx-.5,v.y-ty-.5)<2.2))return{x:tx+.5,y:ty+.5}}return null}
function makeVehicle(type,x,y,ang){const vt=VT[type];const v={id:vehicles.length,type,x,y,ang:ang??RF(-Math.PI,Math.PI),spd:0,fuel:Math.round(vt.tank*RF(.05,.75)),cond:RI(55,100),col:pick(vt.cols),driver:null,pax:[],alarm:R()<.35,alarmT:0,wrecked:false,burnT:0,group:null,dest:null,path:null,pi:0,repath:0,stuckT:0,revT:0,noiseT:0,chkT:R()};vehicles.push(v);return v}
function spawnVehicles(){
  const target=Math.max(12,Math.round(CFG.pop/6));
  for(const b of buildings){const d=b.doors[0],dx=d%W,dy=(d/W)|0;
    if(b.type==='police')for(let k=0;k<2;k++){const p=carSpotNear(dx,dy,5);if(p){const v=makeVehicle('police',p.x,p.y);v.fuel=Math.round(VT.police.tank*RF(.5,1))}}
    if(b.type==='hospital'){const p=carSpotNear(dx,dy,5);if(p)makeVehicle('ambulance',p.x,p.y)}
    if(b.type==='barn'&&R()<.8){const p=carSpotNear(dx,dy,5);if(p)makeVehicle('pickup',p.x,p.y)}
  }
  let tries=0;while(vehicles.length<target&&tries++<6000){const x=RI(1,W-2),y=RI(1,H-2),i=y*W+x;if(tiles[i]!==T.ROAD||!carOK[i])continue;
    const hz=getT(x-1,y)===T.ROAD&&getT(x+1,y)===T.ROAD,edge=getT(x,y-1)!==T.ROAD||getT(x,y+1)!==T.ROAD,edgeV=getT(x-1,y)!==T.ROAD||getT(x+1,y)!==T.ROAD;
    if(!edge&&!edgeV)continue;if(vehicles.some(v=>Math.hypot(v.x-x-.5,v.y-y-.5)<2.5))continue;
    const r=R(),type=r<.55?'sedan':r<.8?'pickup':'van';makeVehicle(type,x+.5,y+.5,hz?(R()<.5?0:Math.PI):(R()<.5?Math.PI/2:-Math.PI/2))}
}

/* ---------------- people ---------------- */
function baseSkill(){return .06+(R()+R())/2*.5}
function makePerson(first,last,home,hh){
  const pool=JOBS.filter(j=>!j.wk.length||j.wk.some(t=>buildings.some(b=>b.type===t)));
  let tw=pool.reduce((s,j)=>s+j.w,0),r=R()*tw,job=pool[0];for(const j of pool){r-=j.w;if(r<=0){job=j;break}}
  const age=job.age?RI(...job.age):RI(19,64);
  const a={id:agents.length,kind:'h',first,last,name:first+' '+last,age,job:job.n,home,house:hh,work:-1,
    trust:(R()+R()+R())/3,fitness:baseSkill()+(age<30?.15:age>55?-.15:0)+.1,firearms:baseSkill()*.8,melee:baseSkill(),crafting:baseSkill(),farming:baseSkill()*.8,survival:baseSkill(),firstAid:baseSkill()*.8,bravery:(R()+R())/2,
    inv:{food:RI(1,4),meds:R()<.2?1:0,ammo:0,mats:0,fuel:0},gun:null,mel:null,hp:100,maxHp:100,hunger:RI(10,40),stamina:100,fear:0,
    aware:false,inf:0,infT:0,bittenKnown:false,judged:false,group:null,rel:new Map(),shelter:null,
    act:{t:'idle'},busy:false,thinkT:R(),atkT:0,path:null,pathI:0,pathGoal:-1,repath:0,stuck:0,x:0,y:0,hostileT:0,sleeping:false,toldN:0,hop:0,
    shirt:job.c||pick(BRIGHT),skin:pick(SKIN),hair:age>62?pick(['#8a8a8a','#d8d0c0','#b0aca4']):pick(HAIR),pants:pick(['#2a3448','#3a3a3a','#4a3a2a','#2a2a30','#55504a']),
    face:RF(-3,3),anim:0,flashT:0,swingT:0,deathT:0,cRot:RF(-3,3),veh:null,trip:null,raid:null,sayT:0,
    stats:{zk:0,hk:0,shots:0,hits:0,bitten:0,spread:0,looted:0,crafted:0,harvest:0,healed:0,ate:0,dist:0,driven:0,trades:0},log:[],diedAt:null,cause:'',riseT:-1,destroyed:false};
  for(const[k,v]of Object.entries(job.b))a[k]+=v;
  for(const[k]of SKILLS)a[k]=clamp(a[k],.02,.98);
  a.maxHp=Math.round(80+a.fitness*40);a.hp=a.maxHp;
  if(job.wk.length){const cand=buildings.filter(b=>job.wk.includes(b.type));if(cand.length){const hb=buildings[home];cand.sort((p,q)=>Math.hypot(p.x-hb.x,p.y-hb.y)-Math.hypot(q.x-hb.x,q.y-hb.y));a.work=cand[Math.min(cand.length-1,Math.floor(R()*R()*cand.length))].id}}
  if(job.kit)job.kit(a);
  if(!a.gun&&R()<CFG.guns*.6){a.gun=R()<.6?GUNS.pistol:GUNS.shotgun;a.inv.ammo=RI(6,18)}
  const p=randFloor(buildings[home]);a.x=p.x;a.y=p.y;
  agents.push(a);return a;
}
function populate(){
  const res=buildings.filter(b=>b.type==='house'||b.type==='apart').map(b=>({b,cap:b.type==='house'?RI(1,5):RI(8,18)}));
  for(let i=res.length-1;i>0;i--){const j=Math.floor(R()*(i+1));[res[i],res[j]]=[res[j],res[i]]}
  let left=CFG.pop,hh=0,pass=0;
  while(left>0&&pass<20){for(const r of res){if(left<=0)break;if(r.cap<=0)continue;const n=Math.min(left,r.cap,RI(1,4));const last=pick(LAST);
    for(let k=0;k<n;k++)makePerson(pick(FIRST),last,r.b.id,hh);if(r.b.type==='house'&&!r.b.family){r.b.family=last;r.b.name=last+' House'}r.cap-=n;left-=n;hh++}
    pass++;res.forEach(r=>r.cap+=2)}
}
function randFloor(b){return{x:RI(b.x+1,b.x+b.w-2)+RF(.25,.75),y:RI(b.y+1,b.y+b.h-2)+RF(.25,.75)}}

/* ---------------- pathfinding (walking & driving) ---------------- */
let pfG,pfP,pfSeen,pfClosed,pfStamp=0,hI,hF,hn=0;
const HEAPMAX=140000;
function initPF(){const n=W*H;pfG=new Float32Array(n);pfP=new Int32Array(n);pfSeen=new Uint32Array(n);pfClosed=new Uint32Array(n);hI=new Int32Array(HEAPMAX);hF=new Float32Array(HEAPMAX);pfStamp=0}
const walk=i=>{const t=tiles[i];return t!==T.WALL&&t!==T.WATER&&t!==T.TREE};
function hpush(i,f){if(hn>=HEAPMAX)return;let k=hn++;hI[k]=i;hF[k]=f;while(k>0){const p=(k-1)>>1;if(hF[p]<=hF[k])break;const ti=hI[p],tf=hF[p];hI[p]=hI[k];hF[p]=hF[k];hI[k]=ti;hF[k]=tf;k=p}}
function hpop(){const top=hI[0];hn--;if(hn>0){hI[0]=hI[hn];hF[0]=hF[hn];let k=0;for(;;){const l=2*k+1,r=l+1;let m=k;if(l<hn&&hF[l]<hF[m])m=l;if(r<hn&&hF[r]<hF[m])m=r;if(m===k)break;const ti=hI[m],tf=hF[m];hI[m]=hI[k];hF[m]=hF[k];hI[k]=ti;hF[k]=tf;k=m}}return top}
const DIRS=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
function findPath(sx,sy,tx,ty,car){
  if(tx<0||ty<0||tx>=W||ty>=H||sx<0||sy<0||sx>=W||sy>=H)return null;
  const ok=car?(i=>carOK[i]===1):walk;
  let s=sy*W+sx,g=ty*W+tx;
  if(!ok(g)){let f=-1;for(let r=1;r<5&&f<0;r++)for(let dy=-r;dy<=r&&f<0;dy++)for(let dx=-r;dx<=r;dx++){const x=tx+dx,y=ty+dy;if(x>=0&&y>=0&&x<W&&y<H&&ok(y*W+x)){f=y*W+x;break}}if(f<0)return null;g=f}
  const st=++pfStamp,gx=g%W,gy=(g/W)|0;hn=0;
  const hh=i=>{const dx=Math.abs(i%W-gx),dy=Math.abs(((i/W)|0)-gy);return(dx+dy-.586*Math.min(dx,dy))*(car?.55:1)};
  pfG[s]=0;pfSeen[s]=st;pfP[s]=-1;hpush(s,hh(s));
  let exp=0,best=s,bestH=hh(s);const maxE=car?16000:9000;
  while(hn>0){const c=hpop();if(pfClosed[c]===st)continue;pfClosed[c]=st;if(c===g)break;if(++exp>maxE)break;
    const ch=hh(c);if(ch<bestH){bestH=ch;best=c}
    const cx=c%W,cy=(c/W)|0;
    for(let k=0;k<8;k++){const nx=cx+DIRS[k][0],ny=cy+DIRS[k][1];if(nx<0||ny<0||nx>=W||ny>=H)continue;const ni=ny*W+nx;if(!ok(ni))continue;
      if(k>3&&(!ok(cy*W+nx)||!ok(ny*W+cx)))continue;
      const tt=tiles[ni];const tc=car?(tt===T.ROAD?.55:tt===T.FARM?2:1.4):(tt===T.ROAD?.85:1);
      const ng=pfG[c]+(k>3?1.414:1)*tc;
      if(pfSeen[ni]!==st||ng<pfG[ni]){pfSeen[ni]=st;pfG[ni]=ng;pfP[ni]=c;hpush(ni,ng+hh(ni))}}}
  const end=pfClosed[g]===st?g:best;const path=[];for(let c=end;c!==-1&&path.length<6000;c=pfP[c])path.push(c);return path.reverse();
}
function los(x0,y0,x1,y1){let x=x0|0,y=y0|0;const ex=x1|0,ey=y1|0,dx=Math.abs(ex-x),dy=-Math.abs(ey-y),sx=x<ex?1:-1,sy=y<ey?1:-1;let e=dx+dy,n=0;
  while(!(x===ex&&y===ey)&&n++<60){if(tiles[y*W+x]===T.WALL)return false;const e2=2*e;if(e2>=dy){e+=dy;x+=sx}if(e2<=dx){e+=dx;y+=sy}}return true}

/* ---------------- spatial grid ---------------- */
const CELL=4;let gCols,gRows,gHead,gNext;
function initGrid(){gCols=Math.ceil(W/CELL);gRows=Math.ceil(H/CELL);gHead=new Int32Array(gCols*gRows)}
function buildGrid(){gHead.fill(-1);if(!gNext||gNext.length<agents.length)gNext=new Int32Array(agents.length*2);for(const a of agents){if(a.kind==='d')continue;const c=((a.y/CELL)|0)*gCols+((a.x/CELL)|0);gNext[a.id]=gHead[c];gHead[c]=a.id}}
function near(x,y,r,fn){const c0=Math.max(0,((x-r)/CELL)|0),c1=Math.min(gCols-1,((x+r)/CELL)|0),r0=Math.max(0,((y-r)/CELL)|0),r1=Math.min(gRows-1,((y+r)/CELL)|0),r2=r*r;
  for(let gy=r0;gy<=r1;gy++)for(let gx=c0;gx<=c1;gx++)for(let i=gHead[gy*gCols+gx];i!==-1;i=gNext[i]){const o=agents[i];const dx=o.x-x,dy=o.y-y;if(dx*dx+dy*dy<=r2)fn(o,Math.sqrt(dx*dx+dy*dy))}}

/* ---------------- time & weather ---------------- */
const gameMin=()=>startMin+simT*MPS,hour=()=>(gameMin()/60)%24,day=()=>Math.floor(gameMin()/1440)+1;
const isNight=()=>{const h=hour();return h>=20||h<6};
function stampAt(t){const m=Math.floor(startMin+t*MPS)%1440;return'D'+(Math.floor((startMin+t*MPS)/1440)+1)+' '+String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')}
const stamp=()=>stampAt(simT);
function darknessAt(t){const h=((startMin+t*MPS)/60)%24;let d=0;if(h>=21||h<5)d=.72;else if(h>=19)d=(h-19)/2*.72;else if(h<7)d=(7-h)/2*.72;return d}
const darkness=()=>darknessAt(simT);
const WX={clear:'Clear skies',overcast:'Overcast',rain:'Rain',fog:'Fog'};
function weatherTick(dt){weather.t-=dt;if(weather.t>0)return;const r=R();const k=r<.5?'clear':r<.7?'overcast':r<.88?'rain':'fog';if(k!==weather.k&&k!=='overcast')ev(k==='clear'?'The skies clear.':k==='rain'?'Rain sweeps in. The dead hear less, and so do you.':'A thick fog rolls in.','');weather.k=k;weather.t=RF(4,12)*HOUR}
const sightMul=()=>weather.k==='fog'?.6:weather.k==='rain'?.8:1;
const noiseMul=()=>weather.k==='rain'?.7:1;

/* ---------------- events ---------------- */
let feedDirty=true;
function ev(text,cls,...who){const e={t:stamp(),st:simT,text,cls:cls||''};if(cls==='bad'||cls==='grp'||cls==='dip')e.major=/first|BROADCAST|raid|fell|alliance|formed|executed|exiled|broke through|wrecked|merged/i.test(text);events.unshift(e);if(events.length>500)events.pop();for(const a of who)if(a)plog(a,text);feedDirty=true;return e}
function plog(a,text){a.log.unshift({t:stamp(),text});if(a.log.length>50)a.log.pop()}
function noise(x,y,r){noises.push({x,y,r:r*noiseMul(),t:4})}
function say(a,cat,force){if(a.kind!=='h'&&a.kind!=='z')return;if(!force&&(a.sayT>simT||R()>.5))return;a.sayT=simT+6;V.say(a,typeof cat==='string'&&LINES[cat]?pick(LINES[cat]):cat)}

/* ---------------- relationships, groups, diplomacy ---------------- */
function rel(a,b){let v=a.rel.get(b.id);if(v===undefined){v=(a.trust-.5)*.8+(b.trust-.5)*.3+(a.house===b.house?.75:0)+(a.work>=0&&a.work===b.work?.15:0)+RF(-.1,.1);a.rel.set(b.id,v)}return v}
function adjRel(a,b,d){a.rel.set(b.id,clamp(rel(a,b)+d,-1,1.5))}
const lead=a=>a.trust*.3+a.bravery*.4+a.survival*.3+a.firearms*.2+a.fitness*.1;
function makeGroup(a){const g={id:groups.length,name:a.last+"'s group",color:GCOL[groups.length%GCOL.length],leader:a,members:[a],shelter:null,stash:0,follow:false,alive:true,formed:stamp(),tick:R()*2,dip:new Map(),meet:{},veh:null,stats:{trades:0,raids:0}};groups.push(g);a.group=g;ev(a.name+' formed a survivor group','grp',a);say(a,'group');return g}
function joinGroup(a,g){if(a.group===g)return;if(a.group)leaveGroup(a,true);g.members.push(a);a.group=g;plog(a,'Joined '+g.name)}
function leaveGroup(a,quiet){const g=a.group;if(!g)return;g.members=g.members.filter(m=>m!==a);a.group=null;if(!g.members.length){g.alive=false;if(g.shelter&&g.shelter.claim===g)g.shelter.claim=null;if(g.veh){g.veh.group=null;g.veh=null}if(!quiet)ev(g.name+' is gone','bad')}else if(g.leader===a)elect(g)}
function elect(g){let best=null;for(const m of g.members)if(!best||lead(m)>lead(best))best=m;if(ctrl&&g.members.includes(ctrl))best=ctrl;g.leader=best;g.name=best.last+"'s group";plog(best,'Now leads the group')}
function dipGet(g1,g2){if(!g1||!g2||g1===g2)return 1;let v=g1.dip.get(g2.id);if(v===undefined){v=(rel(g1.leader,g2.leader)+rel(g2.leader,g1.leader))*.3;g1.dip.set(g2.id,v);g2.dip.set(g1.id,v)}return v}
function dipAdj(g1,g2,d){if(!g1||!g2)return;const v=clamp(dipGet(g1,g2)+d,-1,1);g1.dip.set(g2.id,v);g2.dip.set(g1.id,v)}
const dipState=v=>v<=-.4?'Hostile':v<.1?'Wary':v<.5?'Neutral':'Allied';
function strength(g){return g.members.reduce((s,m)=>s+1+m.melee*.5+m.fitness*.3+(m.gun&&m.inv.ammo>0?1.5+m.firearms:0)+(m.mel?.4:0),0)}
const ITEMS=['food','ammo','meds','fuel','mats'],IVAL={food:1,ammo:.35,meds:3,fuel:.6,mats:.8};
function supplies(g){const s={food:g.stash,ammo:0,meds:0,fuel:0,mats:0};for(const m of g.members)for(const k of ITEMS)s[k]+=m.inv[k];return s}
function needOf(g){const s=supplies(g),n=g.members.length;return{food:s.food<n*3,ammo:s.ammo<n*5&&g.members.some(m=>m.gun),meds:s.meds<Math.ceil(n/3),fuel:!!g.veh&&s.fuel<10,mats:s.mats<4}}
function surplusOf(g){const s=supplies(g),n=g.members.length;return{food:s.food>n*8,ammo:s.ammo>n*15,meds:s.meds>n,fuel:s.fuel>25,mats:s.mats>12}}
function takeFrom(g,item,n){let got=0;if(item==='food'){const t=Math.min(g.stash,n);g.stash-=t;got+=t}for(const m of g.members.slice().sort((a,b)=>b.inv[item]-a.inv[item])){if(got>=n)break;const t=Math.min(m.inv[item],n-got);m.inv[item]-=t;got+=t}return got}
function giveTo(g,item,n,rep){if(item==='food')g.stash+=n;else(rep&&rep.group===g?rep:g.leader).inv[item]+=n}
const isHostile=(a,o)=>o.hostileT>0||(!!a.group&&!!o.group&&a.group!==o.group&&dipGet(a.group,o.group)<=-.4);
const playerSide=g=>!!ctrl&&(g===ctrl.group);

/* AI <-> AI negotiation when representatives meet */
function negotiate(a,b){
  const ga=a.group,gb=b.group,v=dipGet(ga,gb);ga.meet[gb.id]=gb.meet[ga.id]=simT;
  const tr=(ga.leader.trust+gb.leader.trust)/2;
  if(v<=-.4){say(a,'hostile',true);if((a.gun&&a.inv.ammo>0)||a.mel){a.act={t:'fight',tgt:b};a.busy=false}ev(ga.name+' and '+gb.name+' clashed on sight','dip');return}
  const sa=strength(ga),sb=strength(gb),na=needOf(ga),nb=needOf(gb),pa=surplusOf(ga),pb=surplusOf(gb);
  const small=ga.members.length<=gb.members.length?ga:gb,big=small===ga?gb:ga;
  if(small.members.length<=3&&small.members.length+big.members.length<=12&&v>.2&&R()<.45){
    for(const m of small.members.slice()){joinGroup(m,big);m.busy=false}
    big.stash+=small.stash;small.stash=0;small.alive=false;if(small.shelter&&small.shelter.claim===small)small.shelter.claim=null;
    V.say(small===ga?a:b,'Mind if we join you?');V.say(small===ga?b:a,'Welcome aboard.');ev(small.name.replace("'s group","")+"'s people merged into "+big.name,'dip');return}
  if(v>.35&&tr>.45&&R()<.4){dipAdj(ga,gb,.4);V.say(a,'We should watch each other\'s backs.');V.say(b,'Agreed.');ev(ga.name+' and '+gb.name+' formed an alliance','dip');return}
  const wantA=ITEMS.find(k=>na[k]&&pb[k]),wantB=ITEMS.find(k=>nb[k]&&pa[k]);
  if(wantA&&wantB&&wantA!==wantB){
    if(R()<.45+v*.4+tr*.2){const qa=Math.max(1,Math.round(6/IVAL[wantA])),qb=Math.max(1,Math.round(qa*IVAL[wantA]/IVAL[wantB]));
      const ga1=takeFrom(gb,wantA,qa),gb1=takeFrom(ga,wantB,qb);giveTo(ga,wantA,ga1,a);giveTo(gb,wantB,gb1,b);dipAdj(ga,gb,.12);ga.stats.trades++;gb.stats.trades++;a.stats.trades++;b.stats.trades++;
      V.say(a,'Trade '+wantB+' for '+wantA+'?');V.say(b,'Deal.');V.float(a.x,a.y-1,'+'+ga1+' '+wantA,'#ffd28a');ev(ga.name+' traded '+gb1+' '+wantB+' to '+gb.name+' for '+ga1+' '+wantA,'dip')}
    else{dipAdj(ga,gb,-.05);V.say(b,'Not interested.')}
    return}
  if(sa>sb*1.6&&ga.leader.trust<.35&&na.food&&R()<.5){
    V.say(a,'Your supplies. Now.');
    if(R()<.3+(sa/sb-1.6)*.3-gb.leader.bravery*.3){const f=Math.ceil(supplies(gb).food*.4),got=takeFrom(gb,'food',f);ga.stash+=got;dipAdj(ga,gb,-.35);V.say(b,'Fine. Take it.');ev(ga.name+' extorted '+got+' food from '+gb.name,'dip')}
    else{dipAdj(ga,gb,-.6);V.say(b,'Over my dead body.');a.act={t:'fight',tgt:b};a.busy=false;b.act={t:'fight',tgt:a};b.busy=false;ev(gb.name+' refused '+ga.name+"'s demands. Shots are fired",'dip')}
    return}
  dipAdj(ga,gb,.03);if(R()<.3){V.say(a,pick(['Seen many of them?','Stay safe out there.','Watch the north road.']));V.say(b,pick(['Too many.','You too.','Thanks.']))}
}
/* AI group makes an offer to the player's group */
function aiOfferToPlayer(rep,me){
  const gb=rep.group,ga=me.group;const v=ga?dipGet(ga,gb):(rel(rep,me)-.2);gb.meet['p']=simT;if(ga)ga.meet[gb.id]=simT;
  if(v<=-.4){say(rep,'hostile',true);if(rep.gun||rep.mel){rep.act={t:'fight',tgt:me};rep.busy=false}return}
  const nb=needOf(gb),pb=surplusOf(gb),mine={food:me.inv.food+(ga?ga.stash:0),ammo:me.inv.ammo,meds:me.inv.meds,fuel:me.inv.fuel,mats:me.inv.mats};
  const want=ITEMS.find(k=>nb[k]&&mine[k]>=3),give=ITEMS.find(k=>pb[k]&&k!==want);
  let o=null;
  if(want&&give){const qw=Math.min(mine[want],Math.max(2,Math.round(5/IVAL[want]))),qg=Math.max(1,Math.round(qw*IVAL[want]/IVAL[give]*RF(1,1.3)));o={kind:'trade',want,qw,give,qg,text:'Trade you '+qg+' '+give+' for '+qw+' '+want+'?'}}
  else if(ga&&v>.3&&R()<.5)o={kind:'alliance',text:'We should look out for each other. Alliance?'};
  else if(!ga||ga.members.length<4&&gb.members.length<10&&R()<.4)o={kind:'invite',text:'You look like you could use friends. Join us?'};
  else if(strength(gb)>(ga?strength(ga):1)*2.2&&gb.leader.trust<.35)o={kind:'demand',item:'food',qw:Math.max(2,Math.ceil(mine.food*.5)),text:'Hand over half your food and nobody gets hurt.'};
  if(o){o.rep=rep;o.g=gb;V.say(rep,o.text,true);V.offer(o)}
}
function resolveOffer(o,accept){
  const me=ctrl;if(!me)return'';const gb=o.g,ga=me.group;
  if(!accept){if(o.kind==='demand'){if(ga)dipAdj(ga,gb,-.6);adjRel(o.rep,me,-.6);o.rep.hostileT=60;o.rep.act={t:'fight',tgt:me};o.rep.busy=false;V.say(o.rep,'Wrong answer.',true);return'They attack!'}if(ga)dipAdj(ga,gb,-.04);return'You decline.'}
  if(o.kind==='trade'){const have=o.want==='food'?me.inv.food+(ga?ga.stash:0):me.inv[o.want];if(have<o.qw)return'You no longer have enough.';payPlayer(o.want,o.qw);const got=takeFrom(gb,o.give,o.qg);me.inv[o.give]+=got;if(ga)dipAdj(ga,gb,.15);adjRel(o.rep,me,.2);me.stats.trades++;GS.trades++;V.sfx('chime');V.float(me.x,me.y-1,'+'+got+' '+o.give,'#ffd28a');ev(me.name+' traded with '+gb.name,'dip',me);return'Traded '+o.qw+' '+o.want+' for '+got+' '+o.give+'.'}
  if(o.kind==='alliance'){if(!ga)return'';dipAdj(ga,gb,.5);ev(ga.name+' and '+gb.name+' formed an alliance','dip');V.sfx('chime');return'Alliance formed with '+gb.name+'.'}
  if(o.kind==='invite'){joinGroup(me,gb);ev(me.name+' joined '+gb.name,'grp',me);return'You joined '+gb.name+'. Their leader is '+gb.leader.first+'.'}
  if(o.kind==='demand'){payPlayer('food',o.qw);gb.stash+=o.qw;if(ga)dipAdj(ga,gb,-.3);return'You hand over '+o.qw+' food.'}
  return'';
}
function payPlayer(item,n){const me=ctrl,ga=me.group;let left=n;const t=Math.min(me.inv[item],left);me.inv[item]-=t;left-=t;if(left>0&&ga)takeFrom(ga,item,left)}
/* the player proposes something to another person's group */
function dealOdds(target,kind,p){
  const me=ctrl,gb=target.group,ga=me.group;const v=gb?(ga?dipGet(ga,gb):rel(target,me)-.1):rel(target,me);
  const sa=ga?strength(ga):1+me.melee+(me.gun?1.5:0),sb=gb?strength(gb):1+target.melee+(target.gun?1.5:0);
  const tt=gb?gb.leader.trust:target.trust;
  switch(kind){
    case'trade':{const gv=p.qg*IVAL[p.give],wv=p.qw*IVAL[p.want];const pool=gb?supplies(gb)[p.want]:target.inv[p.want];if(pool<p.qw)return 0;const scarce=gb?needOf(gb)[p.want]:false;return clamp(.5+(gv/wv-1)*.9+v*.3-(scarce?.35:0),0,.97)}
    case'alliance':return gb&&ga?clamp(.15+v*.8+tt*.3,0,.95):0;
    case'invite':{const n=gb?gb.members.length:1;return clamp(.2+v*.6+(sa/sb-1)*.2-(n>3?.3:0),0,.95)}
    case'join':return gb&&gb.members.length<12?clamp(.35+v*.6+tt*.2-(ga?.2:0),0,.95):0;
    case'demand':{const b=gb?gb.leader.bravery:target.bravery;return clamp(.1+(sa/sb-1.3)*.35-b*.3,0,.9)}
  }return 0;
}
function playerDeal(target,kind,p){
  const me=ctrl;if(!me||target.kind!=='h')return'';const gb=target.group,ga=me.group;const odds=dealOdds(target,kind,p);const ok=R()<odds;
  if(!target.aware)becomeAware(target,'was warned by '+me.name);
  const rep=target;let msg='';
  if(kind==='trade'){if(ok){const have=p.give==='food'?me.inv.food+(ga?ga.stash:0):me.inv[p.give];if(have<p.qg)return'You don\'t have that much '+p.give+'.';payPlayer(p.give,p.qg);const got=gb?takeFrom(gb,p.want,p.qw):Math.min(target.inv[p.want],p.qw);if(!gb)target.inv[p.want]-=got;if(gb)giveTo(gb,p.give,p.qg,rep);else target.inv[p.give]+=p.qg;me.inv[p.want]+=got;if(ga&&gb)dipAdj(ga,gb,.12);adjRel(target,me,.2);me.stats.trades++;GS.trades++;V.say(rep,'Deal.',true);V.sfx('chime');msg='Deal. You got '+got+' '+p.want+'.'}else{V.say(rep,'Not a chance.',true);adjRel(target,me,-.05);msg=target.first+' turns the offer down.'}}
  else if(kind==='alliance'){if(ok){dipAdj(ga,gb,.5);V.say(rep,'Agreed.',true);ev(ga.name+' and '+gb.name+' formed an alliance','dip');msg='Alliance formed.'}else{dipAdj(ga,gb,-.05);V.say(rep,'We don\'t know you.',true);msg='They aren\'t ready to commit.'}}
  else if(kind==='invite'){if(ok){if(!ga){makeGroup(me);me.group.follow=true}const mg=me.group;const recruits=gb?gb.members.slice():[target];for(const m of recruits){joinGroup(m,mg);m.busy=false}if(gb){mg.stash+=gb.stash;gb.stash=0;gb.alive=false}V.say(rep,'Lead the way.',true);ev((gb?gb.name:target.name)+' joined '+me.name,'grp');msg=recruits.length+' joined your group.'}else{V.say(rep,'We\'re fine on our own.',true);msg='They decline.'}}
  else if(kind==='join'){if(ok){joinGroup(me,gb);V.say(rep,'Welcome.',true);ev(me.name+' joined '+gb.name,'grp',me);msg='You joined '+gb.name+'.'}else{V.say(rep,'We can\'t feed another mouth.',true);msg='They turn you away.'}}
  else if(kind==='demand'){if(ok){const pool=gb?supplies(gb).food:target.inv.food;const n=Math.ceil(pool*.4);const got=gb?takeFrom(gb,'food',n):(target.inv.food-=Math.min(n,target.inv.food),Math.min(n,pool));me.inv.food+=got;if(ga&&gb)dipAdj(ga,gb,-.4);adjRel(target,me,-.6);V.say(rep,'Take it and go.',true);msg='They hand over '+got+' food.'}else{if(ga&&gb)dipAdj(ga,gb,-.6);adjRel(target,me,-.8);target.hostileT=0;const fighters=gb?gb.members.filter(m=>dist(m,me)<12):[target];for(const f of fighters){f.act={t:'fight',tgt:me};f.busy=false}V.say(rep,'Big mistake.',true);msg='They refuse, and attack.'}}
  return msg;
}

/* ---------------- group AI tick ---------------- */
function groupTick(g,dt){
  g.tick-=dt;if(g.tick>0)return;g.tick=2;
  g.members=g.members.filter(m=>m.kind==='h');if(!g.members.length){g.alive=false;return}
  if(!g.members.includes(g.leader))elect(g);
  const L_=g.leader;
  if(!g.shelter||g.shelter.overrun>3){if(g.shelter&&g.shelter.claim===g)g.shelter.claim=null;g.shelter=chooseShelter(L_,g);if(g.shelter){g.shelter.claim=g;if(L_!==ctrl)plog(L_,'Chose '+g.shelter.name+' as a base')}}
  if(g.shelter){const b=g.shelter;let zn=0;near(b.x+b.w/2,b.y+b.h/2,Math.max(b.w,b.h)*.6,o=>{if(o.kind==='z')zn++});b.overrun=zn>g.members.length*1.5?(b.overrun||0)+1:0;if(b.overrun===3)ev(g.name+' lost '+b.name+' to the dead','bad')}
  if(g.veh&&(g.veh.wrecked||g.veh.group!==g))g.veh=null;
  if(!g.veh&&g.shelter&&!g.vehTarget&&R()<.3){let best=null,bd=40;for(const v of vehicles){if(v.wrecked||v.group||v.driver||v.fuel<4||v.cond<25)continue;const d=Math.hypot(v.x-g.shelter.x,v.y-g.shelter.y);if(d<bd){bd=d;best=v}}g.vehTarget=best}
  for(const m of g.members){if(!m.bittenKnown||m.judged||m===L_)continue;m.judged=true;
    const comp=g.members.reduce((s,x)=>s+x.trust,0)/g.members.length*.6+clamp(rel(L_,m),0,1)*.4;
    if(L_===ctrl){V.toast(m.first+' in your group has been bitten. Your call.');continue}
    if(R()<comp*.85){ev(g.name+' chose to keep bitten '+m.name+' with them','grp',m)}
    else if(L_.trust<.4&&L_.gun&&L_.inv.ammo>0&&R()<.7){L_.act={t:'fight',tgt:m,exec:true};L_.busy=false;L_.state='Executing '+m.first;ev(L_.name+' moved to execute bitten '+m.name,'bad',L_,m)}
    else{leaveGroup(m,true);for(const x of g.members)adjRel(m,x,-.6);m.exiled=g.id;ev(m.name+' was exiled from '+g.name+' after being bitten','bad',m)}}
  /* meet other groups */
  for(const m of g.members){if(m.veh||m===ctrl)continue;let found=null;near(m.x,m.y,6,o=>{if(found||o.kind!=='h'||o.veh)return;
      if(o===ctrl&&!(ctrl.group===g)){if(simT-(g.meet['p']||-1e9)>120)found=o;return}
      if(o.group&&o.group!==g&&o.group.alive&&!playerSide(o.group)&&simT-(g.meet[o.group.id]||-1e9)>90)found=o;
      if(o.group&&playerSide(o.group)&&o.group!==g&&simT-(g.meet['p']||-1e9)>120&&dist(o,ctrl)<10)found=ctrl});
    if(found){if(found===ctrl)aiOfferToPlayer(m,ctrl);else negotiate(m,found);break}}
  /* raids on hostile groups */
  if(L_!==ctrl&&g.shelter&&g.members.length>=3&&R()<.025&&g.stash<g.members.length*2&&L_.trust<.5){
    const tgt=groups.find(o=>o.alive&&o!==g&&o.shelter&&!playerSide(o)&&dipGet(g,o)<=-.2&&o.stash>5&&strength(g)>strength(o)*1.2);if(tgt)dipAdj(g,tgt,-.3);
    if(tgt){const raiders=g.members.filter(m=>m!==L_&&(m.gun&&m.inv.ammo>0||m.mel)&&m.bravery>.35).slice(0,3);
      if(raiders.length){for(const m of raiders){m.raid={g:tgt};m.busy=false;m.trip=null}g.stats.raids++;GS.raids++;ev(g.name+' launched a raid on '+tgt.name+' at the '+tgt.shelter.name,'dip')}}}
}
function chooseShelter(a,g){let best=null,bs=-1e9;
  for(const b of buildings){const cx=b.x+b.w/2,cy=b.y+b.h/2,d=Math.hypot(cx-a.x,cy-a.y);if(d>70)continue;let zn=0;near(cx,cy,10,o=>{if(o.kind==='z')zn++});
    const s=Math.min(b.w*b.h,160)/30-b.doors.length*1.5+Math.min(b.loot.food+b.loot.meds*2,60)/20+Math.min(b.loot.guns,4)*.6+Math.min(b.loot.ammo,100)/60-d/6-zn*3-(b.claim&&b.claim!==g?14:0)+(b.id===a.home?2.5:0)-(b.overrun?10:0);
    if(s>bs){bs=s;best=b}}return best}
const base=a=>(a.group&&a.group.shelter)||a.shelter;
const inside=(a,b)=>b&&bldMap[(a.y|0)*W+(a.x|0)]===b.id;

/* ---------------- combat ---------------- */
function grow(a,k,v){a[k]=Math.min(.99,a[k]+v)}
function fire(a,t){
  if(!a.gun||a.inv.ammo<=0||a.atkT>0)return false;const d=dist(a,t);if(d>a.gun.range)return false;
  a.inv.ammo--;a.stats.shots++;a.atkT=a.gun.cd*(1.3-a.firearms*.5);a.face=Math.atan2(t.y-a.y,t.x-a.x);
  const sg=a.gun.n==='Shotgun';const p=clamp(.2+a.firearms*.62-d/a.gun.range*.3-(darkness()>.3?.12:0)-a.fear/400+(sg?.2:0)-(weather.k==='fog'?.08:0),.05,.95);
  const hit=R()<p,ex=t.x+(hit?0:RF(-1,1)),ey=t.y+(hit?0:RF(-1,1));
  tracers.push({x1:a.x,y1:a.y,x2:ex,y2:ey,t:.18,hit});V.muzzle(a,ex,ey,sg);V.sfx(sg?'shotgun':'gun',a.x,a.y);noise(a.x,a.y,24);grow(a,'firearms',.003);
  if(hit){a.stats.hits++;const head=t.kind==='z'&&R()<.06+a.firearms*.3;if(head)V.float(t.x,t.y-1,'Headshot','#ffd28a');damage(a,t,head?999:a.gun.dmg*RF(.8,1.2))}
  if(R()<.04)say(a,'shoot');
  return true;
}
function strike(a,t){
  if(a.atkT>0)return;a.atkT=1.15-a.fitness*.35;noise(a.x,a.y,5);a.face=Math.atan2(t.y-a.y,t.x-a.x);a.swingT=.25;V.swing(a);
  const p=clamp(.5+a.melee*.4-a.fear/400-(a.hp<30?.15:0),.1,.95);a.stamina=Math.max(0,a.stamina-4);
  grow(a,'melee',.004);grow(a,'fitness',.0008);
  if(R()<p){V.sfx('hit',t.x,t.y);damage(a,t,(a.mel?a.mel.dmg:6)*(.6+a.fitness*.3+a.melee*.4)*RF(.8,1.2)*(t.kind==='z'?(a.mel?.85:.5):1))}
}
function damage(src,t,dmg){
  t.flashT=.15;V.blood(t.x,t.y,Math.atan2(t.y-src.y,t.x-src.x),dmg>60?10:5);
  if(t.kind==='z'){t.zhp-=dmg;const ang=Math.atan2(t.y-src.y,t.x-src.x),nx=t.x+Math.cos(ang)*.12,ny=t.y+Math.sin(ang)*.12;if(canStand(t,nx,ny)){t.x=nx;t.y=ny}
    if(t.zhp<=0){t.kind='d';t.destroyed=true;t.riseT=-1;t.deathT=.5;t.destroyedAt=stamp();t.cause+=(t.cause?' · ':'')+'Destroyed by '+src.name;src.stats.zk++;plog(t,'Put down by '+src.name);V.blood(t.x,t.y,0,14,true);if(src.stats.zk%10===0||src.stats.zk===1)plog(src,'Destroyed '+t.name+' (zombie kill #'+src.stats.zk+')')}}
  else if(t.kind==='h'){t.hp-=dmg;adjRel(t,src,-.5);if(src.group&&t.group&&src.group!==t.group)dipAdj(src.group,t.group,-.12);becomeAware(t,'was attacked');
    if(t.hp<=0){src.stats.hk++;killHuman(t,'Killed by '+src.name,src);near(t.x,t.y,8,o=>{if(o.kind==='h'&&o!==src)adjRel(o,src,-.4)});return}
    if(t!==ctrl&&t.act.tgt!==src&&src.kind==='h'){if((t.mel||t.gun)&&t.bravery>.4){t.act={t:'fight',tgt:src};t.busy=false;t.state='Fighting back against '+src.first}else flee(t,[src])}}
}
function zombieBite(z,h){
  const wasAware=h.aware;becomeAware(h,'was attacked');z.face=Math.atan2(h.y-z.y,h.x-z.x);z.swingT=.3;
  const dodge=h.sleeping?.03:clamp(.1+h.melee*.28+h.fitness*.18-h.fear/500,.05,.65)*(wasAware?1:.4);
  noise(h.x,h.y,8);h.grabT=1.4;
  if(R()<dodge){grow(h,'melee',.002);return}
  h.hp-=RI(8,16);h.fear=Math.min(100,h.fear+20);h.flashT=.15;V.blood(h.x,h.y,Math.atan2(h.y-z.y,h.x-z.x),6);V.sfx('bite',h.x,h.y);
  if(!h.inf&&R()<CFG.bite){infect(h,z);V.float(h.x,h.y-1,'Bitten','#ff6a7a');say(h,'bitten',true)}else if(R()<.4)V.sfx('scream',h.x,h.y);
  near(h.x,h.y,8,o=>{if(o.kind==='h'&&!o.aware&&R()<.8)becomeAware(o,'saw '+h.first+' attacked')});
  if(h.hp<=0)killHuman(h,'Killed by '+(z.name?'the zombie that was '+z.name:'a zombie'),z);
  else if(h!==ctrl)h.thinkT=0;
}
function infect(h,src){
  h.inf=1;h.infT=RF(CFG.incMin,Math.max(CFG.incMin,CFG.incMax))*HOUR;h.stats.bitten++;h.infAt=stamp();
  if(src){src.stats.spread++;plog(h,'Bitten by the zombie that was '+src.name);plog(src,'Bit '+h.name)}
  let seen=false;if(h.group)near(h.x,h.y,8,o=>{if(o.kind==='h'&&o!==h&&o.group===h.group)seen=true});
  if(seen||(h.group&&R()<h.trust*.7))h.bittenKnown=true;
  if(h===ctrl)V.toast('You have been bitten.');
}
function killHuman(h,cause,killer){
  if(h.veh)exitVeh(h);
  h.kind='d';h.diedAt=stamp();h.cause=cause;h.hp=0;h.busy=false;h.act={t:'idle'};h.deathT=.6;h.trip=null;h.raid=null;
  const byZ=killer&&killer.kind==='z';
  h.riseT=(h.inf===2)?RF(5,15):(h.inf||byZ||CFG.rise)?RF(20,50):-1;
  if(h.inv.food||h.inv.meds||h.inv.ammo||h.inv.mats||h.inv.fuel||h.gun||h.mel)piles.push({x:h.x,y:h.y,food:h.inv.food,meds:h.inv.meds,ammo:h.inv.ammo,mats:h.inv.mats,fuel:h.inv.fuel,gun:h.gun,mel:h.mel,name:h.name});
  h.inv={food:0,meds:0,ammo:0,mats:0,fuel:0};h.gun=null;h.mel=null;
  if(h.group)leaveGroup(h);
  V.blood(h.x,h.y,0,16,true);V.sfx('scream',h.x,h.y);
  near(h.x,h.y,8,o=>{if(o.kind==='h')o.fear=Math.min(100,o.fear+20)});
  ev(h.name+' died: '+cause,'bad',h);
  if(GS.firstDeath===undefined){GS.firstDeath=simT;V.banner('First blood',h.name+' is dead.')}
  if(h===ctrl){ctrl=null;V.toast(h.first+' is dead. Pick someone else from the roster to keep playing.')}
}
function becomeAware(a,why,hop){if(a.aware||a.kind!=='h')return;a.aware=true;a.hop=hop||0;a.awareAt=stamp();a.sleeping=false;a.fear=Math.min(100,a.fear+30);a.busy=false;a.act={t:'idle'};awareTotal++;plog(a,'Learned the truth: '+why);
  if(awareTotal===1){ev(a.name+' is the first to realize the dead are walking','bad',a);V.banner('The dead walk',a.name+' saw it first.')}}
function flee(a,threats){
  let vx=0,vy=0;for(const z of threats){const d=Math.max(.5,dist(a,z));vx+=(a.x-z.x)/d/d;vy+=(a.y-z.y)/d/d}
  const ang0=Math.atan2(vy,vx);let best=null,bs=-1e9;const b=base(a);
  if(b){const cx=b.x+b.w/2,cy=b.y+b.h/2,ba=Math.atan2(cy-a.y,cx-a.x);let dd=Math.abs(ba-ang0);if(dd>Math.PI)dd=2*Math.PI-dd;if(dd<1.1&&Math.hypot(cx-a.x,cy-a.y)<35){best=randFloor(b);bs=1}}
  if(!best)for(let k=0;k<8;k++){const ang=ang0+RF(-1,1)*(k<4?.6:1.4),r=RF(6,11),x=a.x+Math.cos(ang)*r,y=a.y+Math.sin(ang)*r;if(x<1||y<1||x>=W-1||y>=H-1||!walk((y|0)*W+(x|0)))continue;let zn=0;near(x,y,5,o=>{if(o.kind==='z')zn++});const s=-zn*3-k*.2;if(s>bs){bs=s;best={x,y}}}
  if(!best)best={x:a.x+Math.cos(ang0)*3,y:a.y+Math.sin(ang0)*3};
  a.act={t:'flee',x:best.x,y:best.y};a.busy=false;a.state='Fleeing';if(a.aware)say(a,'scared');
}

/* ---------------- movement ---------------- */
function canStand(a,x,y){if(x<0||y<0)return false;const tx=x|0,ty=y|0;if(tx>=W||ty>=H)return false;const i=ty*W+tx,t=tiles[i];if(t===T.WALL||t===T.WATER||t===T.TREE)return false;if(a.kind==='z'&&barHP[i]>0){a.bar=i;return false}return true}
function stepTo(a,tx,ty,spd,dt){
  let dx=tx-a.x,dy=ty-a.y;const d=Math.hypot(dx,dy);if(d<1e-4)return 0;
  const m=Math.min(d,spd*dt);dx=dx/d*m;dy=dy/d*m;const ox=a.x,oy=a.y;
  if(canStand(a,a.x+dx,a.y))a.x+=dx;if(canStand(a,a.x,a.y+dy))a.y+=dy;
  const mv=Math.hypot(a.x-ox,a.y-oy);if(a.stats)a.stats.dist+=mv;
  if(mv>.001){a.face=a.face+angNorm(Math.atan2(a.y-oy,a.x-ox)-a.face)*.35;a.anim+=mv*(a.kind==='z'?2.6:3.2)}
  if(mv<m*.3){a.stuck+=dt;if(a.stuck>1.2){a.stuck=0;a.path=null;a.repath=0;for(let k=0;k<6;k++){const nx=a.x+RF(-.4,.4),ny=a.y+RF(-.4,.4);if(canStand(a,nx,ny)){a.x=nx;a.y=ny;break}}}}else a.stuck=Math.max(0,a.stuck-dt);
  return d-m;
}
function moveTo(a,gx,gy,spd,dt){
  const d=Math.hypot(gx-a.x,gy-a.y);if(d<.3)return true;
  if(d<3.5&&los(a.x,a.y,gx,gy)){a.path=null;stepTo(a,gx,gy,spd,dt);return false}
  const gi=(gy|0)*W+(gx|0);a.repath-=dt;
  if((!a.path||(a.pathGoal!==gi&&a.repath<=0))&&pathBudget>0){pathBudget--;a.path=findPath(a.x|0,a.y|0,gx|0,gy|0,false);a.pathI=1;a.pathGoal=gi;a.repath=a.kind==='z'?1.2:2.5}
  if(a.path&&a.pathI<a.path.length){const n=a.path[a.pathI],wx=n%W+.5,wy=((n/W)|0)+.5;stepTo(a,wx,wy,spd,dt);if(Math.hypot(wx-a.x,wy-a.y)<.3)a.pathI++}
  else if(a.path){a.path=null;stepTo(a,gx,gy,spd,dt)}
  return false;
}
function speed(a,run){if(a.grabT>0)return .25;let s=run&&a.stamina>2?2.2+a.fitness*1.8:1.3+a.fitness*.4;if(a.hp<40)s*=.75;if(a.inf===2)s*=.6;if(a.hunger>90)s*=.85;return s}

/* ---------------- vehicles ---------------- */
function canDrive(x,y){if(x<.5||y<.5||x>=W-.5||y>=H-.5)return false;return driveable(tiles[(y|0)*W+(x|0)])}
function vehStep(v,dt,thr,steer){
  const vt=VT[v.type],t=tiles[(v.y|0)*W+(v.x|0)];const max=vt.spd*(t===T.ROAD?1:t===T.FARM?.4:.55)*(v.cond<30?.7:1);
  if(v.fuel<=0)thr=Math.min(thr,0);
  const brake=thr!==0&&Math.sign(thr)!==Math.sign(v.spd)&&Math.abs(v.spd)>.2;
  const ns=v.spd+thr*(brake?16:6.5)*dt;v.spd=brake&&Math.sign(ns)!==Math.sign(v.spd)?0:ns;v.spd-=v.spd*(thr===0?1.4:.35)*dt;v.spd=clamp(v.spd,-max*.4,max);v.braking=brake||(thr===0&&Math.abs(v.spd)>.5);
  v.ang+=steer*dt*2.4*clamp(Math.abs(v.spd)/3,0,1)*Math.sign(v.spd||1);
  const c=Math.cos(v.ang),s=Math.sin(v.ang),nx=v.x+c*v.spd*dt,ny=v.y+s*v.spd*dt,hl=vt.len/2;
  if(canDrive(nx+c*hl,ny+s*hl)&&canDrive(nx-c*hl,ny-s*hl)&&canDrive(nx,ny)){const m=Math.hypot(nx-v.x,ny-v.y);v.x=nx;v.y=ny;if(v.driver)v.driver.stats.driven+=m}
  else{if(Math.abs(v.spd)>3){v.cond-=Math.abs(v.spd)*1.6;V.sfx('crash',v.x,v.y);noise(v.x,v.y,14);V.dust(v.x+c*hl,v.y+s*hl,8);if(v.cond<=0)wreck(v,'crashed')}v.spd*=-.25}
  if(Math.abs(v.spd)>.1)v.fuel=Math.max(0,v.fuel-Math.abs(v.spd)*dt*.045);
  if(Math.abs(v.spd)>2.5){near(v.x,v.y,.95,o=>{if(o.kind==='z'){damage(v.driver||o,o,Math.abs(v.spd)*9);const kx=o.x+c*.6,ky=o.y+s*.6;if(canStand(o,kx,ky)){o.x=kx;o.y=ky}v.spd*=.85;v.cond-=.8;V.sfx('thud',o.x,o.y);if(o.kind==='d'&&v.driver)GS.carKills++}
      else if(o.kind==='h'&&o.veh!==v&&Math.abs(v.spd)>4&&!(o.hitT>simT)){o.hitT=simT+1;o.hp-=Math.abs(v.spd)*3;o.flashT=.2;V.blood(o.x,o.y,v.ang,6);if(v.driver)adjRel(o,v.driver,-.4);if(o.hp<=0)killHuman(o,'Run over by '+(v.driver?v.driver.name:'a car'),v.driver)}})}
  if(v.cond<=0&&!v.wrecked)wreck(v,'destroyed');
}
function enterVeh(a,v,driver){if(driver){if(v.driver)return false;v.driver=a}else{if(v.pax.length>=VT[v.type].seats-1)return false;v.pax.push(a)}a.veh=v;a.path=null;a.x=v.x;a.y=v.y;if(v.alarmT>0)v.alarmT=0;v.alarm=false;return true}
function exitVeh(a){const v=a.veh;if(!v)return;a.veh=null;if(v.driver===a)v.driver=null;else v.pax=v.pax.filter(p=>p!==a);
  const c=Math.cos(v.ang+Math.PI/2),s=Math.sin(v.ang+Math.PI/2);for(const[ox,oy]of[[c,s],[-c,-s],[-Math.cos(v.ang)*1.4,-Math.sin(v.ang)*1.4],[Math.cos(v.ang)*1.4,Math.sin(v.ang)*1.4],[c*2,s*2],[-c*2,-s*2]]){const x=v.x+ox*1.1,y=v.y+oy*1.1;if(canStand(a,x,y)){a.x=x;a.y=y;return}}}
function wreck(v,why){if(v.wrecked)return;v.wrecked=true;v.burnT=RF(40,90);v.spd=0;v.cond=0;V.explode(v.x,v.y);V.sfx('explode',v.x,v.y);noise(v.x,v.y,30);
  const occ=[v.driver,...v.pax].filter(Boolean);for(const a of occ){exitVeh(a);a.hp-=RI(10,30);a.trip=null;if(a.hp<=0)killHuman(a,'Died when a '+VT[v.type].n.toLowerCase()+' '+why)}
  if(v.group){v.group.veh=null;v.group=null}ev('A '+VT[v.type].n.toLowerCase()+' was wrecked'+(occ.length?' with '+occ.length+' aboard':''),'bad')}
function aiDrive(v,dt){
  const d=v.dest;if(!d)return'fail';const dd=Math.hypot(d.x-v.x,d.y-v.y);
  if(dd<2){v.spd*=.55;vehStep(v,dt,0,0);if(Math.abs(v.spd)<.6){v.spd=0;return'arrived'}return'driving'}
  v.repath-=dt;if((!v.path||v.repath<=0)&&pathBudget>0){pathBudget--;v.path=findPath(v.x|0,v.y|0,d.x|0,d.y|0,true);v.pi=1;v.repath=10}
  let tx=d.x,ty=d.y;
  if(v.path){while(v.pi<v.path.length-1){const n=v.path[v.pi];if(Math.hypot(n%W+.5-v.x,((n/W)|0)+.5-v.y)<1.7)v.pi++;else break}if(v.pi<v.path.length){const n=v.path[Math.min(v.path.length-1,v.pi+1)];tx=n%W+.5;ty=((n/W)|0)+.5}}
  const diff=angNorm(Math.atan2(ty-v.y,tx-v.x)-v.ang);
  if(v.revT>0){v.revT-=dt;vehStep(v,dt,-1,-Math.sign(diff));return'driving'}
  const thr=Math.abs(diff)>1.3?.3:dd<6?.45:1;vehStep(v,dt,thr,clamp(diff*2.4,-1,1));
  if(Math.abs(v.spd)<.35){v.stuckT+=dt;if(v.stuckT>2){v.stuckT=0;v.revT=1.1;v.stuckN=(v.stuckN||0)+1;v.path=null;if(v.stuckN>6){v.stuckN=0;return'fail'}}}else v.stuckT=0;
  return v.fuel<=0?'fail':'driving';
}
function outsideSpot(b,extra){
  for(const d of b.doors){const dx=d%W,dy=(d/W)|0;for(const[ox,oy]of[[0,-1],[0,1],[-1,0],[1,0]]){const i=(dy+oy)*W+dx+ox;if(bldMap[i]!==b.id&&walk(i)){
    for(let r=2+extra;r<9+extra;r++){const x=dx+ox*r,y=dy+oy*r;if(x>0&&y>0&&x<W&&y<H&&carOK[y*W+x])return{x:x+.5,y:y+.5}}
    const p=carSpotNear(dx+ox*(3+extra),dy+oy*(3+extra),4);if(p)return p}}}
  return null}
function updateVehicle(v,dt){
  if(v.wrecked){if(v.burnT>0)v.burnT-=dt;return}
  v.chkT-=dt;
  if(v.chkT<=0){v.chkT=1;
    if(v.alarm&&!v.driver){let z=false;near(v.x,v.y,1.3,o=>{if(o.kind==='z')z=true});if(z&&R()<.3){v.alarm=false;v.alarmT=25;ev('A car alarm is blaring, drawing the dead','bad')}}
    if(v.alarmT>0){v.alarmT--;noise(v.x,v.y,32);V.sfx('alarm',v.x,v.y)}
    if(v.driver&&Math.abs(v.spd)>.5)noise(v.x,v.y,12)}
  const d=v.driver;
  if(d&&d!==ctrl&&d.trip){const r=aiDrive(v,dt);if(r==='arrived')tripArrive(d);else if(r==='fail'){const why=v.fuel<=0?'ran out of fuel':'got stuck';plog(d,'The '+VT[v.type].n.toLowerCase()+' '+why);exitVeh(d);d.trip=null}}
  else if(!d||d!==ctrl){if(Math.abs(v.spd)>.01)vehStep(v,dt,0,0)}
  for(const a of [v.driver,...v.pax])if(a){a.x=v.x;a.y=v.y}
}

/* ---------------- supply runs ---------------- */
function startTrip(a,v,target,kind){a.trip={v,target,kind,stage:'walk'};a.busy=false;plog(a,kind==='fetch'?'Went to claim a '+VT[v.type].n.toLowerCase():'Set out on a supply run to the '+target.name)}
function tripStep(a){
  const tr=a.trip,v=tr.v;
  if(v.wrecked||(v.driver&&v.driver!==a)){a.trip=null;return false}
  if(tr.stage==='walk'||tr.stage==='return'){
    if(tr.stage==='walk'&&v.fuel<=1){a.trip=null;return false}
    if(dist(a,v)<1.7){const bb=base(a);const dest=tr.stage==='walk'&&tr.kind!=='fetch'?outsideSpot(tr.target,0):bb?outsideSpot(bb,2):null;if(!dest){a.trip=null;return false}
      enterVeh(a,v,true);v.dest=dest;v.path=null;v.stuckN=0;tr.stage=tr.stage==='walk'?'out':'home';a.state=tr.stage==='out'?(tr.kind==='fetch'?'Driving the '+VT[v.type].n.toLowerCase()+' back to base':'Driving to the '+tr.target.name):'Driving back to base';V.sfx('engine',v.x,v.y);return true}
    a.act={t:'go',x:v.x,y:v.y,run:true};a.state=tr.stage==='walk'?'Heading to the '+VT[v.type].n.toLowerCase():'Running back to the '+VT[v.type].n.toLowerCase();return true}
  if(tr.stage==='loot'){if(a.busy)return true;if(tr.looted){tr.stage='return';return tripStep(a)}
    const p=randFloor(tr.target);work(a,'loot',p.x,p.y,2.5*(1.2-a.survival*.4),tr.target,'Raiding the shelves at '+tr.target.name);tr.looted=true;return true}
  return false;
}
function tripArrive(a){const tr=a.trip,v=a.veh;exitVeh(a);
  if(tr.stage==='out'){if(tr.kind==='fetch'){const g=a.group;if(g&&!g.veh){g.veh=v;v.group=g;g.vehTarget=null;ev(g.name+' claimed a '+VT[v.type].n.toLowerCase(),'grp',a)}a.trip=null}else tr.stage='loot'}
  else{a.trip=null;plog(a,'Returned from a supply run')}}

/* ---------------- farming ---------------- */
function fieldAt(x,y){for(const f of fields)if(x>=f.x&&x<f.x+f.w&&y>=f.y&&y<f.y+f.h)return f;return null}
function fieldGrow(f,dt,mul){if(!f.crop||f.g>=1)return;f.g=Math.min(1,f.g+dt/(CROPS[f.crop].days*24*HOUR)*mul)}
function harvest(a,f){const n=Math.max(3,Math.round(f.w*f.h*CROPS[f.crop].yld*(.5+a.farming)*.18));a.inv.food=Math.min(40,a.inv.food+n);a.stats.harvest+=n;GS.harvested+=n;plog(a,'Harvested '+n+' food ('+CROPS[f.crop].n.toLowerCase()+')');V.float(a.x,a.y-1,'+'+n+' food','#e8d27a');V.sfx('chime',a.x,a.y);f.crop=null;f.g=0}
function findPlot(cx,cy){for(let k=0;k<50;k++){const w=RI(5,7),h=RI(4,5),x=Math.round(cx+RF(-12,12)),y=Math.round(cy+RF(-12,12));if(free(x-1,y-1,w+2,h+2))return{x,y,w,h}}return null}
function tillPlot(p,owner){paint(p.x,p.y,p.w,p.h,T.FARM);const f={id:fields.length,x:p.x,y:p.y,w:p.w,h:p.h,name:'Garden plot',crop:null,g:0,owner,seed:RI(1,1e6)};fields.push(f);computeCarOK();V.tilesChanged(p.x-1,p.y-1,p.w+2,p.h+2);return f}

/* ---------------- human AI ---------------- */
function sight(a){if(a.sleeping)return 1.6;return(4.5+5.5*(1-darkness()/.72))*sightMul()}
function thinkHuman(a){
  if(a.veh)return;
  const sr=sight(a);let nz=null,nd=1e9,cnt=0;const zs=[];
  near(a.x,a.y,sr,(o,d)=>{if(o.kind!=='z')return;if(d<6){cnt++;zs.push(o)}if(d<nd&&(d<2||los(a.x,a.y,o.x,o.y))){nd=d;nz=o}});
  if(nz)a.fear=Math.min(100,a.fear+(6+cnt*4)*(1.2-a.bravery));
  if(!a.aware){
    if(nz){if(nd<7&&R()<.22+a.bravery*.2+(a.sawOdd?.3:0)){becomeAware(a,'saw the dead walking');say(a,'scared',true)}
      else if(nd<9&&!a.sawOdd&&R()<a.trust*.6){a.sawOdd=true;a.act={t:'help',tgt:nz};a.busy=false;a.state='Going to help a "sick" stranger';say(a,'odd',true);return}
      a.sawOdd=true}
    if(!a.aware){if(a.act.t==='help'&&a.act.tgt.kind==='z')return;if(a.busy)return;routine(a);return}
  }
  if(a.hop<2&&R()<.5)near(a.x,a.y,2.5,o=>{if(o.kind==='h'&&!o.aware&&o.toldN<3){o.toldN++;if(R()<(.2+o.trust*.45+(o.house===a.house?.35:0))*(a.hop?.4:1))becomeAware(o,'was warned by '+a.name,a.hop+1)}});
  if(nz){combat(a,nz,nd,cnt,zs);return}
  if(a.act.t==='flee'&&a.fear>40)return;
  if(a.act.t==='fight'&&a.act.tgt.kind==='h')return;
  if((a.mel||a.gun)&&a.bravery>(a.raid?.2:.35)&&R()<(a.raid?.7:.3)){let hh=null;near(a.x,a.y,8,o=>{if(!hh&&o.kind==='h'&&o!==a&&!o.veh&&isHostile(a,o)&&(o!==ctrl||o.hostileT>0||(a.group&&ctrl.group&&dipGet(a.group,ctrl.group)<=-.4)))hh=o});if(hh){a.act={t:'fight',tgt:hh};a.busy=false;a.state='Confronting '+hh.first;say(a,'hostile');return}}
  needs(a);
}
function combat(a,z,d,n,zs){
  a.busy=false;
  const canShoot=a.gun&&a.inv.ammo>0&&d<=a.gun.range;
  const panic=a.fear>80&&a.bravery<.4;
  const conf=a.melee*.45+a.fitness*.25+a.bravery*.35+(a.mel?.2:-.25)+a.hp/400-n*.18-a.fear/250;
  if(canShoot&&!panic&&(d>1.3||!a.mel)&&n<=3+a.firearms*8+a.bravery*3){a.act={t:'fight',tgt:z};a.state=n>1?'Holding off '+n+' zombies':'Shooting a zombie';return}
  if(d<1.6){if(conf>.45||a.stamina<10){a.act={t:'fight',tgt:z};a.state='Fighting hand to hand'}else flee(a,zs.length?zs:[z]);return}
  if(!panic&&conf>.75&&n<=2&&a.mel){a.act={t:'fight',tgt:z};a.state='Taking down a zombie';return}
  flee(a,zs.length?zs:[z]);
}
function routine(a){
  const h=hour(),hb=buildings[a.home];
  if(a.visitDay!==day()){a.visitDay=day();const pub=buildings.filter(b=>['store','market','diner','church','mall','school','gas'].includes(b.type));a.visit=pub.length&&R()<.45?pick(pub):null}
  if(a.hunger>60){if(a.inv.food>0){work(a,'eat',a.x,a.y,1.5,null,'Eating');return}if(hb.loot.food>0){const p=randFloor(hb);work(a,'loot',p.x,p.y,2,hb,'Getting food at home');return}const sh=buildings.filter(b=>(b.type==='store'||b.type==='market'||b.type==='diner'||b.type==='mall')&&b.loot.food>0).sort((p,q)=>Math.hypot(p.x-a.x,p.y-a.y)-Math.hypot(q.x-a.x,q.y-a.y))[0];if(sh){const p=randFloor(sh);work(a,'loot',p.x,p.y,2.5,sh,'Buying groceries at the '+sh.name);return}}
  let tb,label;
  if(h<7||h>=22){tb=hb;label='Asleep at home'}
  else if(h<17&&a.work>=0){tb=buildings[a.work];label='At work ('+tb.name+')'}
  else if(h<17){tb=a.visit||hb;label=tb===hb?'At home':'Out at the '+tb.name}
  else if(h<20&&a.visit){tb=a.visit;label='Out at the '+tb.name}
  else{tb=hb;label='Home for the evening'}
  if(!a.rt||a.rtB!==tb.id||a.rtT<=0){a.rtB=tb.id;a.rt=randFloor(tb);a.rtT=RF(15,50)}
  a.act={t:'go',x:a.rt.x,y:a.rt.y};a.sleeping=(h<7||h>=22)&&inside(a,hb);a.state=a.sleeping?label:inside(a,tb)?label:'Heading to '+tb.name;
}
function work(a,kind,x,y,timer,data,label){a.act={t:'work',kind,x,y,timer,data};a.busy=true;a.state=label}
function lootScore(b,need){const l=b.loot;switch(need){case'food':return l.food;case'meds':return l.meds*3;case'ammo':return l.ammo/5;case'mats':return l.mats;case'fuel':return l.fuel/3;case'weapon':return l.guns*6+l.melee*3}return 0}
function findLoot(a,need,maxD,noPiles){
  let best=null,bs=0;
  for(const b of buildings){const cx=b.x+b.w/2,cy=b.y+b.h/2,d=Math.hypot(cx-a.x,cy-a.y);if(d>maxD)continue;let v=lootScore(b,need);if(v<=0)continue;if(!b.searched)v*=.75;let zn=0;near(cx,cy,8,o=>{if(o.kind==='z')zn++});
    const s=Math.min(v,12)*2-d/(maxD>60?12:4)-zn*(5-a.bravery*3);if(s>bs){bs=s;best={b}}}
  if(!noPiles)for(const p of piles){const d=Math.hypot(p.x-a.x,p.y-a.y);if(d>25)continue;const v=need==='weapon'?(p.gun?6:0)+(p.mel?3:0):need==='meds'?p.meds*3:need==='ammo'?p.ammo/5:(p[need]||0);if(v<=0)continue;const s=Math.min(v,12)*2-d/4+2;if(s>bs){bs=s;best={p}}}
  return best;
}
function goLoot(a,need,maxD){const t=findLoot(a,need,maxD);if(!t)return false;if(t.b){const p=randFloor(t.b);work(a,'loot',p.x,p.y,2.5*(1.2-a.survival*.4),t.b,'Scavenging '+t.b.name+' for '+need)}else work(a,'loot',t.p.x,t.p.y,1.5,t.p,'Searching the belongings of '+t.p.name);return true}
function tryRun(a,need){const g=a.group;if(!g||!g.veh||isNight()||a.fear>40)return false;const v=g.veh;if(v.wrecked||v.driver||v.fuel<6||v.cond<20||dist(a,v)>25)return false;
  const t=findLoot(a,need,160,true);if(!t||!t.b)return false;if(Math.hypot(t.b.x-a.x,t.b.y-a.y)<30)return false;startTrip(a,v,t.b,'run');return true}
function needs(a){
  if(a.busy)return;
  if(a.trip&&tripStep(a))return;
  const g=a.group,b=base(a),night=isNight();
  if(a.raid){const tg=a.raid.g;if(!tg.alive||!tg.shelter||tg.stash<=0){a.raid=null}else if(!inside(a,tg.shelter)){const p=randFloor(tg.shelter);a.act={t:'go',x:p.x,y:p.y,run:true};a.state='Raiding '+tg.name;return}else{work(a,'steal',a.x,a.y,3,tg,'Stealing from '+tg.name+"'s stash");return}}
  if(a.hp<a.maxHp*.6&&a.inv.meds>0){work(a,'selfheal',a.x,a.y,2,null,'Treating own wounds');return}
  if(a.hunger>55&&a.inv.food>0){work(a,'eat',a.x,a.y,1.5,null,'Eating');return}
  if(g&&g.stash>0&&a.hunger>55&&a.inv.food===0&&b){const p=randFloor(b);work(a,'take',p.x,p.y,1,null,'Getting food from the group stash');return}
  if(!g&&R()<.35){let cand=null,cs=.15;near(a.x,a.y,4,o=>{if(o.kind!=='h'||o===a||!o.aware||o.veh||o.hostileT>0||o===ctrl)return;const r=rel(a,o)+(o.group?.15:-.15);if(o.group&&(o.group.members.length>=12||rel(o.group.leader,a)<-.05||o.group.id===a.exiled||playerSide(o.group)))return;if(r>cs){cs=r;cand=o}});
    if(cand){if(cand.group)joinGroup(a,cand.group);else{const L_=lead(a)>=lead(cand)?a:cand;const ng=makeGroup(L_);joinGroup(L_===a?cand:a,ng)}return}}
  if(a.hunger>60&&a.inv.food<2&&(!g||g.stash<2)){if(goLoot(a,'food',night?20:50))return;if(tryRun(a,'food'))return}
  if(a.hunger>80&&a.inv.food===0&&a.trust<.3&&R()<.12){let v=null;near(a.x,a.y,10,o=>{if(o.kind==='h'&&o!==a&&!o.veh&&o.inv.food>0&&(!g||o.group!==g)&&!v)v=o});if(v){a.act={t:'rob',tgt:v};a.busy=true;a.state='Going to rob '+v.first;say(a,'rob');return}}
  if(!a.gun&&!a.mel){if(a.inv.mats>=2&&b&&inside(a,b)){work(a,'craftMel',a.x,a.y,3,null,'Crafting a weapon');return}if(goLoot(a,'weapon',night?15:45))return}
  if(!b){a.shelter=chooseShelter(a,null);if(!a.shelter){a.act={t:'idle'};return}}
  const bb=base(a);
  if(g&&g.follow&&g.leader!==a&&g.leader.kind==='h'){if(g.leader.veh){a.act={t:'idle'};a.state='Waiting for '+g.leader.first;return}if(dist(a,g.leader)>3.5){a.act={t:'go',x:g.leader.x+RF(-1.5,1.5),y:g.leader.y+RF(-1.5,1.5),run:dist(a,g.leader)>8};a.state='Following '+g.leader.first;return}if(R()<.7){a.act={t:'idle'};a.state='Watching '+g.leader.first+"'s back";return}}
  if(!inside(a,bb)&&(night||a.fear>50)){const p=randFloor(bb);a.act={t:'go',x:p.x,y:p.y,run:a.fear>50};a.state='Heading back to '+bb.name;return}
  if(inside(a,bb)){
    if(g&&a.inv.food>4){work(a,'deposit',a.x,a.y,1,null,'Adding food to the group stash');return}
    if(a.inv.mats>=3&&a.crafting>.2){const door=bb.doors.find(i=>barHP[i]<=0);if(door!==undefined){work(a,'barricade',door%W+.5,((door/W)|0)+.5,3.5-a.crafting*1.5,door,'Barricading a door');return}}
    if(a.inv.meds>0&&a.firstAid>.3&&g){const hurt=g.members.find(m=>m!==a&&m.kind==='h'&&!m.veh&&m.hp<m.maxHp*.6&&dist(a,m)<12);if(hurt){work(a,'heal',hurt.x,hurt.y,2.5,hurt,'Treating '+hurt.first);return}}
    if(a.gun&&a.inv.ammo<12&&a.inv.mats>=2&&a.crafting>.45){work(a,'craftAmmo',a.x,a.y,4,null,'Reloading spent casings');return}
    if(!a.mel&&a.inv.mats>=2){work(a,'craftMel',a.x,a.y,3,null,'Crafting a weapon');return}
  }
  if(!night&&a.fear<55){
    const foodLow=g?g.stash<g.members.length*2:a.inv.food<3;
    if(g&&g.veh&&!g.veh.driver&&a.inv.fuel>0&&g.veh.fuel<VT[g.veh.type].tank*.6&&dist(a,g.veh)<30){work(a,'refuel',g.veh.x,g.veh.y,2.5,g.veh,'Refueling the '+VT[g.veh.type].n.toLowerCase());return}
    if(g&&!g.veh&&g.vehTarget&&!g.vehTarget.driver&&!g.vehTarget.wrecked&&!g.members.some(m=>m.trip)&&R()<.35){startTrip(a,g.vehTarget,null,'fetch');tripStep(a);return}
    if(g&&g.veh&&a.inv.fuel<8&&R()<.25){let car=null,cd=25;for(const v of vehicles){if(v===g.veh||v.wrecked||v.driver||v.fuel<3||v.group)continue;const d=Math.hypot(v.x-a.x,v.y-a.y);if(d<cd){cd=d;car=v}}if(car){work(a,'siphon',car.x,car.y,3,car,'Siphoning fuel from a '+VT[car.type].n.toLowerCase());return}if(goLoot(a,'fuel',40))return}
    let f=null,fd=40;for(const x of fields){const d=Math.hypot(x.x+x.w/2-bb.x,x.y+x.h/2-bb.y);if(d<fd&&(!x.owner||x.owner===g)){fd=d;f=x}}
    if(f&&(a.farming>.38||(foodLow&&a.farming>.2)||f.g>=1)){if(g)f.owner=g;const fx=RI(f.x,f.x+f.w-1)+.5,fy=RI(f.y,f.y+f.h-1)+.5;
      if(f.g>=1)work(a,'harvest',fx,fy,5,f,'Harvesting the '+CROPS[f.crop].n.toLowerCase());else if(!f.crop)work(a,'plant',fx,fy,4,f,'Planting the '+f.name.toLowerCase());else work(a,'farm',fx,fy,15,f,'Tending the '+CROPS[f.crop].n.toLowerCase());return}
    if(!f&&g&&a.farming>.42&&a.inv.mats>=2&&R()<.3){const p=findPlot(bb.x+bb.w/2,bb.y+bb.h/2);if(p){work(a,'till',p.x+p.w/2,p.y+p.h/2,8,p,'Tilling a garden plot');return}}
    if(foodLow&&(a.survival+a.bravery>.7||!g||R()<.3)){if(goLoot(a,'food',45))return;if(tryRun(a,'food'))return}
    if(a.inv.meds===0&&R()<.3){if(goLoot(a,'meds',40))return;if(tryRun(a,'meds'))return}
    if(a.gun&&a.inv.ammo<10){if(goLoot(a,'ammo',45))return;if(tryRun(a,'ammo'))return}
    if(a.crafting>.35&&a.inv.mats<3&&bb.doors.some(i=>barHP[i]<=0)&&goLoot(a,'mats',40))return;
  }
  if(!inside(a,bb)||R()<.15){const p=randFloor(bb);a.act={t:'go',x:p.x,y:p.y};a.state=inside(a,bb)?'Keeping watch':'Returning to '+bb.name;return}
  a.act={t:'rest'};a.state=night?'Sheltering for the night':'Resting at '+bb.name;
}
function finish(a){
  const w=a.act,g=a.group;
  switch(w.kind){
    case'loot':takeLoot(a,w.data);break;
    case'eat':if(a.inv.food>0){a.inv.food--;a.hunger=Math.max(0,a.hunger-38);a.stats.ate++}break;
    case'selfheal':if(a.inv.meds>0){a.inv.meds--;a.hp=Math.min(a.maxHp,a.hp+12+a.firstAid*30);grow(a,'firstAid',.01);a.stats.healed++;V.float(a.x,a.y-1,'+HP','#7fe0a0')}break;
    case'heal':{const t=w.data;if(t.kind==='h'&&a.inv.meds>0){a.inv.meds--;t.hp=Math.min(t.maxHp,t.hp+15+a.firstAid*35);grow(a,'firstAid',.015);a.stats.healed++;adjRel(t,a,.25);plog(t,'Patched up by '+a.name);plog(a,'Treated '+t.name);V.float(t.x,t.y-1,'+HP','#7fe0a0')}break}
    case'deposit':if(g){const n=Math.floor((a.inv.food-3)*(.3+a.trust*.7));if(n>0){a.inv.food-=n;g.stash+=n}}break;
    case'take':if(g&&g.stash>0){const n=Math.min(g.stash,2);g.stash-=n;a.inv.food+=n}break;
    case'craftMel':if(a.inv.mats>=2){a.inv.mats-=2;a.mel={n:a.crafting>.6?'Reinforced Spear':'Crafted Spear',dmg:Math.round(13+a.crafting*17)};grow(a,'crafting',.02);a.stats.crafted++;plog(a,'Crafted a '+a.mel.n);V.float(a.x,a.y-1,a.mel.n,'#cfd8d0')}break;
    case'craftAmmo':if(a.inv.mats>=2){a.inv.mats-=2;const n=4+Math.round(a.crafting*8);a.inv.ammo+=n;grow(a,'crafting',.015);a.stats.crafted++;V.float(a.x,a.y-1,'+'+n+' ammo','#cfd8d0')}break;
    case'barricade':if(a.inv.mats>=3&&barHP[w.data]<=0){a.inv.mats-=3;barHP[w.data]=60+a.crafting*140;grow(a,'crafting',.02);a.stats.crafted++;plog(a,'Barricaded a door');V.sfx('thud',a.x,a.y)}break;
    case'plant':{const f=w.data;if(!f.crop){f.crop=pick(Object.keys(CROPS));f.g=.02;grow(a,'farming',.01);plog(a,'Planted '+CROPS[f.crop].n.toLowerCase())}break}
    case'harvest':{const f=w.data;if(f.crop&&f.g>=1)harvest(a,f);break}
    case'till':{const p=w.data;if(a.inv.mats>=2&&free(p.x-1,p.y-1,p.w+2,p.h+2)){a.inv.mats-=2;tillPlot(p,g);grow(a,'farming',.02);ev((g?g.name:a.name)+' started a garden plot','grp',a)}break}
    case'refuel':{const v=w.data;if(!v.wrecked){const n=Math.min(a.inv.fuel,VT[v.type].tank-v.fuel);a.inv.fuel-=n;v.fuel+=n;V.float(v.x,v.y-1,'+'+Math.round(n)+' fuel','#ffb35a')}break}
    case'siphon':{const v=w.data;if(!v.wrecked){const n=Math.min(v.fuel,20-a.inv.fuel);v.fuel-=n;a.inv.fuel+=Math.round(n);a.stats.looted+=Math.round(n);V.float(a.x,a.y-1,'+'+Math.round(n)+' fuel','#ffb35a')}break}
    case'steal':{const tg=w.data;const n=Math.min(tg.stash,15);tg.stash-=n;a.inv.food+=n;dipAdj(g,tg,-.3);ev(a.name+' stole '+n+' food from '+tg.name,'dip',a);a.raid=null;V.float(a.x,a.y-1,'+'+n+' food','#ff8a7a');break}
    case'farm':break;
  }
  a.busy=false;a.act={t:'idle'};
}
function takeLoot(a,src){
  const l=src.loot||src;let got=0;const s=a.survival,before={...a.inv};
  const take=(k,n,cap)=>{const v=Math.max(0,Math.min(l[k]||0,n,cap-a.inv[k]));l[k]-=v;a.inv[k]+=v;got+=v;return v};
  take('food',3+Math.round(s*6)+RI(0,2),20);take('meds',2,6);take('ammo',20+Math.round(a.firearms*20),120);take('mats',4+Math.round(a.crafting*4),12);take('fuel',20,20);
  if(src.gun!==undefined&&!src.loot){if(!a.gun&&src.gun){a.gun=src.gun;src.gun=null;got++}if(!a.mel&&src.mel){a.mel=src.mel;src.mel=null;got++}}
  else{if(!a.gun&&l.guns>0){l.guns--;a.gun=GUNS[pick(GUN_BY[src.type]||['pistol'])];got++;plog(a,'Found a '+a.gun.n+' in '+src.name);V.float(a.x,a.y-1.3,a.gun.n,'#ffd28a')}if(!a.mel&&l.melee>0){l.melee--;a.mel=MELEE[pick(MEL_BY[src.type]||['bat'])];got++}src.searched=true}
  a.stats.looted+=got;grow(a,'survival',.004);
  const gains=ITEMS.map(k=>[k,a.inv[k]-before[k]]).filter(x=>x[1]>0);if(gains.length)V.float(a.x,a.y-.6,gains.slice(0,2).map(x=>'+'+x[1]+' '+x[0]).join('  '),'#e8e2d0');
}

/* ---------------- per-tick updates ---------------- */
function doAct(a,dt){
  const w=a.act;a.running=false;
  switch(w.t){
    case'go':moveTo(a,w.x,w.y,speed(a,w.run),dt);if(w.run)a.running=true;break;
    case'rest':if(a.hunger<80)a.hp=Math.min(a.maxHp,a.hp+dt*.06);break;
    case'help':{const t=w.tgt;if(t.kind!=='z'){a.act={t:'idle'};break}if(dist(a,t)>1.1)moveTo(a,t.x,t.y,speed(a,false),dt);break}
    case'flee':a.running=true;if(moveTo(a,w.x,w.y,speed(a,true),dt)){a.act={t:'idle'};a.thinkT=0}break;
    case'fight':{const t=w.tgt,want=t.veh?null:t;if(t.kind==='d'||!want){a.act={t:'idle'};a.thinkT=0;if(w.exec&&t.kind==='d')ev(a.name+' executed '+t.name+' before they could turn','bad',a);break}
      w.since=(w.since||0)+dt;
      if(t.kind==='h'&&!w.exec&&(t.hp<t.maxHp*.35||w.since>25||a.hp<a.maxHp*.3)){a.act={t:'idle'};a.thinkT=0;if(t.hp<t.maxHp*.35){plog(a,'Beat '+t.name+' in a fight');if(t!==ctrl)flee(t,[a])}else if(a.hp<a.maxHp*.3&&a!==ctrl)flee(a,[t]);break}
      const d=dist(a,t);
      if(a.gun&&a.inv.ammo>0&&d<=a.gun.range&&(d>1.3||!a.mel)&&los(a.x,a.y,t.x,t.y)&&(t.kind==='z'||w.exec||a.trust<.35||t.hostileT>0||isHostile(a,t))){fire(a,t);break}
      if(d>.95){a.running=d>2;moveTo(a,t.x,t.y,speed(a,d>2),dt)}else strike(a,t);break}
    case'rob':{const t=w.tgt;if(t.kind!=='h'||t.veh){a.busy=false;a.act={t:'idle'};break}if(dist(a,t)>1.1){moveTo(a,t.x,t.y,speed(a,false),dt);break}
      a.busy=false;a.hostileT=120;adjRel(t,a,-.7);near(a.x,a.y,8,o=>{if(o.kind==='h'&&o!==a&&o!==t)adjRel(o,a,-.4)});
      if(a.group&&t.group&&a.group!==t.group)dipAdj(a.group,t.group,-.35);if(t!==ctrl&&R()<1-t.bravery*.7-((t.gun||t.mel)?.2:0)){const n=Math.ceil(t.inv.food/2);t.inv.food-=n;a.inv.food+=n;ev(a.name+' robbed '+t.name+' of '+n+' food','bad',a,t);a.act={t:'idle'}}
      else{ev(t.name+' fought back when '+a.name+' tried to rob them','bad',a,t);a.act={t:'fight',tgt:t};if(t!==ctrl){t.act={t:'fight',tgt:a};t.busy=false}}break}
    case'work':{
      if(w.kind==='heal'){const t=w.data;if(t.kind!=='h'||t.veh){a.busy=false;a.act={t:'idle'};break}w.x=t.x;w.y=t.y}
      const near_=w.kind==='heal'?1.2:(w.kind==='refuel'||w.kind==='siphon')?1.5:w.kind==='till'?2.5:.6;
      const d=Math.hypot(w.x-a.x,w.y-a.y);
      if(d>near_){moveTo(a,w.x,w.y,speed(a,false),dt);break}
      w.timer-=dt;a.workAnim=(a.workAnim||0)+dt;
      if(w.kind==='farm'){const f=w.data;fieldGrow(f,dt,(1.2+a.farming*4)*(isNight()?.3:1));grow(a,'farming',.0006*dt);if(f.g>=1&&f.crop){harvest(a,f);a.busy=false;a.act={t:'idle'};break}}
      if(w.timer<=0)finish(a);break}
  }
}
function updateHuman(a,dt){
  a.hunger=Math.min(100,a.hunger+dt*(3.2/HOUR)*(1.15-a.survival*.4));
  if(a.hunger>=100){a.hp-=dt*.07;if(a.hp<=0){killHuman(a,'Starved to death');return}}
  if(a.inf===1){a.infT-=dt;if(a.infT<=0){a.inf=2;a.infT=RF(20,45);a.bittenKnown=true;plog(a,'Burning up with fever');if(a===ctrl)V.toast('You are burning up with fever. You do not have long.')}}
  else if(a.inf===2){a.hp-=dt*.3;a.infT-=dt;if(a.infT<=0||a.hp<=0){killHuman(a,'Succumbed to the infection');return}}
  if(a.grabT>0)a.grabT-=dt;if(a.flashT>0)a.flashT-=dt;if(a.swingT>0)a.swingT-=dt;
  a.fear=Math.max(0,a.fear-dt*2);a.hostileT=Math.max(0,a.hostileT-dt);a.atkT-=dt;if(a.rtT)a.rtT-=dt;
  if(a===ctrl){controlStep(a,dt);return}
  if(a.veh){a.stamina=Math.min(100,a.stamina+dt*5);return}
  a.thinkT-=dt;if(a.thinkT<=0){a.thinkT=.35+R()*.35;thinkHuman(a)}
  if(a.kind!=='h'||a.veh)return;
  doAct(a,dt);
  if(a.running){a.stamina=Math.max(0,a.stamina-dt*10*(1.25-a.fitness));if(R()<dt*3)V.dust(a.x,a.y,1)}else a.stamina=Math.min(100,a.stamina+dt*5);
}
function updateZombie(z,dt){
  z.atkT-=dt;z.thinkT-=dt;z.bar=-1;if(z.flashT>0)z.flashT-=dt;if(z.swingT>0)z.swingT-=dt;
  if(z.thinkT<=0){z.thinkT=.4+R()*.4;
    if(z.tgt&&(z.tgt.kind!=='h'||dist(z,z.tgt)>15))z.tgt=null;
    const dr=(9-3*darkness()/.72)*sightMul();let best=null,bd=1e9;
    near(z.x,z.y,dr,(o,d)=>{if(o.kind!=='h')return;const eff=d/(1-o.survival*.3)*(o.veh&&Math.abs(o.veh.spd)>3?2:1);if(eff<dr&&eff<bd&&(d<2||los(z.x,z.y,o.x,o.y))){bd=eff;best=o}});
    if(best){if(!z.tgt&&R()<.25)V.sfx('groan',z.x,z.y);z.tgt=best}
    if(!z.tgt){let nn=null;for(const n of noises){const d=Math.hypot(n.x-z.x,n.y-z.y);if(d<n.r&&(!nn||n.t>nn.t))nn=n}
      if(nn)z.goal={x:nn.x+RF(-1,1),y:nn.y+RF(-1,1)};else if(!z.goal&&R()<.3){const gx=z.x+RF(-5,5),gy=z.y+RF(-5,5);if(gx>0&&gy>0&&gx<W&&gy<H&&walk((gy|0)*W+(gx|0)))z.goal={x:gx,y:gy}}
      if(R()<.01)V.sfx('groan',z.x,z.y)}}
  const zs=1.5*CFG.zs;
  if(z.tgt){const t=z.tgt,d=dist(z,t);
    if(t.veh){if(d<1.3){if(z.atkT<=0){const v=t.veh;v.cond-=RI(1,3);z.atkT=1.2;z.swingT=.3;V.sfx('thud',v.x,v.y);if(v.cond<=0)wreck(v,'was torn apart')}}else moveTo(z,t.x,t.y,zs,dt)}
    else if(d<.8){if(z.atkT<=0){zombieBite(z,t);z.atkT=1.1+R()*.4}}else moveTo(z,t.x,t.y,zs,dt)}
  else if(z.goal){if(moveTo(z,z.goal.x,z.goal.y,zs*.45,dt))z.goal=null}
  if(z.bar>=0&&z.atkT<=0){barHP[z.bar]-=RI(4,9);z.atkT=1.2;z.swingT=.3;noise(z.x,z.y,6);V.sfx('bang',z.x,z.y);if(barHP[z.bar]<=0){barHP[z.bar]=0;const b=buildings[bldMap[z.bar]];ev('The dead broke through a barricade at '+(b?b.name:'a door'),'bad')}}
  if(tiles[(z.y|0)*W+(z.x|0)]===T.FARM){const f=fieldAt(z.x|0,z.y|0);if(f&&f.g>0)f.g=Math.max(0,f.g-dt*.002)}
  if(R()<.2)near(z.x,z.y,.45,o=>{if(o!==z&&o.kind==='z'){const dx=z.x-o.x||RF(-.1,.1),dy=z.y-o.y||RF(-.1,.1),l=Math.hypot(dx,dy)||1;const nx=z.x+dx/l*.05,ny=z.y+dy/l*.05;if(canStand(z,nx,ny)){z.x=nx;z.y=ny}}});
}
function rise(a){a.kind='z';a.zhp=CFG.zhp;a.tgt=null;a.goal=null;a.atkT=1;a.thinkT=0;a.path=null;a.turnedAt=stamp();a.riseT=-1;a.deathT=0;a.riseAnim=1;plog(a,'Rose as one of the dead');ev(a.name+' rose as a zombie','bad');V.sfx('groan',a.x,a.y)}
function step(dt){
  simT+=dt;buildGrid();pathBudget=70;
  for(const v of vehicles)updateVehicle(v,dt);
  for(const a of agents){if(a.kind==='h')updateHuman(a,dt);else if(a.kind==='z')updateZombie(a,dt);else{if(a.deathT>0)a.deathT-=dt;if(a.riseT>0){a.riseT-=dt;if(a.riseT<=0)rise(a)}}if(a.riseAnim>0)a.riseAnim-=dt}
  for(const g of groups)if(g.alive)groupTick(g,dt);
  for(const f of fields)if(f.crop)fieldGrow(f,dt,(isNight()?.5:1)*(weather.k==='rain'?1.3:1));
  weatherTick(dt);
  for(let i=noises.length-1;i>=0;i--){noises[i].t-=dt;if(noises[i].t<=0)noises.splice(i,1)}
  for(let i=tracers.length-1;i>=0;i--){tracers[i].t-=dt;if(tracers[i].t<=0)tracers.splice(i,1)}
  for(let i=piles.length-1;i>=0;i--){const p=piles[i];if(!p.food&&!p.meds&&!p.ammo&&!p.mats&&!p.fuel&&!p.gun&&!p.mel)piles.splice(i,1)}
  if(simT-lastSample>=HOUR/2){lastSample=simT;sample()}
  if(simT-REC.last>=REC.interval){REC.last=simT;recordFrame()}
  const d=day();if(d!==lastDay){lastDay=d;V.banner('Day '+d,WX[weather.k]+' · '+counts().h+' healthy survivors')}
  if(!broadcastDone){const c=counts();if((CFG.bc>0&&simT>=CFG.bc*HOUR)||c.z>=popInit*.08){broadcastDone=true;ev('EMERGENCY BROADCAST: authorities confirm the dead are rising. Stay indoors.','bad');V.banner('Emergency broadcast','Authorities confirm the dead are rising.');for(const a of agents)if(a.kind==='h'&&!a.aware&&R()<.35+a.trust*.55)becomeAware(a,'heard the emergency broadcast',1)}}
}
function counts(){const c={h:0,u:0,i:0,z:0,d:0,a:0};for(const a of agents){if(a.kind==='h'){if(a.inf)c.i++;else c.h++;if(a.aware)c.a++;else c.u++}else if(a.kind==='z')c.z++;else c.d++}return c}
let chartDirty=true;
function sample(){const c=counts();peakZ=Math.max(peakZ,c.z);timeline.push({t:simT/HOUR,st:simT,stamp:stamp(),h:c.h,i:c.i,z:c.z,d:c.d,g:groups.filter(g=>g.alive).length,aware:c.a});chartDirty=true;
  if(!ended){if(c.h+c.i===0)endGame(false);else if(c.z===0&&c.i===0&&!agents.some(a=>a.kind==='d'&&a.riseT>0)&&simT>HOUR)endGame(true)}}
let endGame=()=>{};

/* ---------------- replay recording ---------------- */
function stateCode(a){if(a.kind==='z')return 4;if(a.kind==='d')return a.destroyed?6:5;if(a.veh)return 7;if(a.inf===2)return 3;if(a.inf)return 2;return a.aware?1:0}
function recordFrame(){
  const n=agents.length,pos=new Int16Array(n*2),st=new Uint8Array(n),gid=new Int16Array(n);
  for(let i=0;i<n;i++){const a=agents[i];pos[i*2]=Math.round(a.x*20);pos[i*2+1]=Math.round(a.y*20);st[i]=stateCode(a);gid[i]=a.group?a.group.id:-1}
  const nv=vehicles.length,vp=new Int16Array(nv*3),vs=new Uint8Array(nv);
  for(let i=0;i<nv;i++){const v=vehicles[i];vp[i*3]=Math.round(v.x*20);vp[i*3+1]=Math.round(v.y*20);vp[i*3+2]=Math.round(angNorm(v.ang)*1000);vs[i]=(v.wrecked?1:0)|(v.driver?2:0)|(v.burnT>0?4:0)}
  const c=counts();
  REC.frames.push({t:simT,pos,st,gid,vp,vs,w:weather.k,c:[c.h,c.i,c.z,c.d],sh:tracers.map(t=>[t.x1,t.y1,t.x2,t.y2])});
  if(REC.frames.length>REC.cap){REC.frames=REC.frames.filter((f,i)=>i%2===0);REC.interval*=2}
}

/* ---------------- player control ---------------- */
const keys={};
let hudMsg=()=>{};
function controlStep(a,dt){
  let mx=0,my=0;if(keys.w||keys.arrowup)my--;if(keys.s||keys.arrowdown)my++;if(keys.a||keys.arrowleft)mx--;if(keys.d||keys.arrowright)mx++;
  a.running=false;a.sleeping=false;
  if(a.veh){const v=a.veh;if(v.driver===a){vehStep(v,dt,-my,mx);a.state=Math.abs(v.spd)>.5?'Driving the '+VT[v.type].n.toLowerCase():'In the '+VT[v.type].n.toLowerCase()}else a.state='Riding along';
    a.stamina=Math.min(100,a.stamina+dt*5);return}
  const moving=mx||my;
  if(moving){if(a.act.t==='work'){a.busy=false;a.act={t:'idle'}}const l=Math.hypot(mx,my);const run=keys.shift&&a.stamina>2;a.running=run;stepTo(a,a.x+mx/l*2,a.y+my/l*2,speed(a,run),dt);a.state=run?'Sprinting':'Moving';if(run&&Math.random()<dt*4)V.dust(a.x,a.y,1)}
  else if(a.act.t==='work'){doAct(a,dt);if(a.act.t!=='work')hudMsg('Done.')}else a.state='Standing';
  if(a.running)a.stamina=Math.max(0,a.stamina-dt*10*(1.25-a.fitness));else a.stamina=Math.min(100,a.stamina+dt*5);
}
function nearestTo(a,r,f){let best=null,bd=r;near(a.x,a.y,r,(o,d)=>{if(o!==a&&f(o)&&d<bd){bd=d;best=o}});return best}
function nearestVeh(a,r){let best=null,bd=r;for(const v of vehicles){if(v.wrecked)continue;const d=Math.hypot(v.x-a.x,v.y-a.y);if(d<bd){bd=d;best=v}}return best}
function playerKey(k){
  const a=ctrl;if(!a)return;
  if(k==='x'){if(a.veh){const v=a.veh;if(Math.abs(v.spd)>2){hudMsg('Slow down first.');return}const riders=v.pax.slice();exitVeh(a);for(const p of riders)exitVeh(p);hudMsg('You get out.');return}
    const v=nearestVeh(a,2.4);if(!v){hudMsg('No vehicle within reach.');return}if(v.driver){hudMsg('Someone is already driving it.');return}
    enterVeh(a,v,true);let n=0;if(a.group)for(const m of a.group.members){if(m!==a&&!m.veh&&dist(m,a)<7&&enterVeh(m,v,false)){m.busy=false;m.act={t:'idle'};n++}}
    V.sfx('engine',v.x,v.y);hudMsg('You get in the '+VT[v.type].n.toLowerCase()+(n?' with '+n+' of your group':'')+'. Fuel '+Math.round(v.fuel)+'/'+VT[v.type].tank+'. W/S drive, A/D steer, Space horn.');return}
  if(a.veh){const v=a.veh;
    if(k===' '){noise(v.x,v.y,26);V.sfx('horn',v.x,v.y);hudMsg('HONK. Every zombie nearby heard that.');return}
    if(k==='u'){if(a.inv.fuel<=0){hudMsg('No fuel cans. Siphon from other cars (U on foot) or loot a gas station.');return}const n=Math.min(a.inv.fuel,VT[v.type].tank-v.fuel);a.inv.fuel-=n;v.fuel+=n;hudMsg('Poured in '+Math.round(n)+' fuel.');return}
    hudMsg('Get out first (X).');return}
  if(k===' '){const z=nearestTo(a,1.5,o=>o.kind==='z')||nearestTo(a,1.5,o=>o.kind==='h'&&o.hostileT>0);if(z){strike(a,z);hudMsg(z.kind==='d'?'Got it.':'Swing!')}else{a.swingT=.25;V.swing(a);hudMsg('Nothing in reach.')}return}
  if(k==='u'){const v=nearestVeh(a,2.2);if(!v){hudMsg('Stand next to a vehicle to siphon fuel.');return}if(v.fuel<1){hudMsg('Bone dry.');return}work(a,'siphon',a.x,a.y,3,v,'Siphoning');hudMsg('Siphoning fuel…');return}
  if(k==='e'){const b=buildings[bldMap[(a.y|0)*W+(a.x|0)]];let p=null,pd=1.6;for(const q of piles){const d=Math.hypot(q.x-a.x,q.y-a.y);if(d<pd){pd=d;p=q}}
    if(p){work(a,'loot',a.x,a.y,1.2,p,'Searching belongings');hudMsg('Searching the belongings of '+p.name+'…')}else if(b){work(a,'loot',a.x,a.y,2.5*(1.2-a.survival*.4),b,'Searching');hudMsg('Searching the '+b.name+'… stand still.')}else hudMsg('Nothing to search here. Go inside a building.');return}
  if(k==='f'){const f=fieldAt(a.x|0,a.y|0);
    if(f){if(a.group)f.owner=a.group;if(f.g>=1&&f.crop){work(a,'harvest',a.x,a.y,4,f,'Harvesting');hudMsg('Harvesting the '+CROPS[f.crop].n.toLowerCase()+'…')}else if(!f.crop){work(a,'plant',a.x,a.y,3,f,'Planting');hudMsg('Planting seeds…')}else{work(a,'farm',a.x,a.y,12,f,'Farming');hudMsg('Tending the '+CROPS[f.crop].n.toLowerCase()+' ('+Math.round(f.g*100)+'% grown)…')}return}
    if(a.inv.mats<2){hudMsg('Stand in a field to farm, or carry 2 materials to till a new plot.');return}const p={x:Math.round(a.x)-2,y:Math.round(a.y)-1,w:5,h:4};if(!free(p.x-1,p.y-1,p.w+2,p.h+2)){hudMsg('Need clear open ground around you (no roads, trees or buildings).');return}work(a,'till',a.x,a.y,6,p,'Tilling');hudMsg('Tilling a garden plot…');return}
  if(k==='b'){if(a.inv.mats<3){hudMsg('Need 3 materials.');return}let door=-1,dd=2.5;for(let y=(a.y|0)-2;y<=(a.y|0)+2;y++)for(let x=(a.x|0)-2;x<=(a.x|0)+2;x++){const i=y*W+x;if(getT(x,y)===T.DOOR&&barHP[i]<=0){const d=Math.hypot(x+.5-a.x,y+.5-a.y);if(d<dd){dd=d;door=i}}}
    if(door>=0){work(a,'barricade',a.x,a.y,3.5-a.crafting*1.5,door,'Barricading');hudMsg('Barricading… stand still.')}else hudMsg('No open door within reach.');return}
  if(k==='c'){if(a.inv.mats>=2){work(a,'craftMel',a.x,a.y,3,null,'Crafting');hudMsg('Crafting a spear…')}else hudMsg('Need 2 materials.');return}
  if(k==='v'){if(a.inv.mats>=2){work(a,'craftAmmo',a.x,a.y,4,null,'Crafting ammo');hudMsg('Packing rounds…')}else hudMsg('Need 2 materials.');return}
  if(k==='q'){if(a.inv.food>0){work(a,'eat',a.x,a.y,1,null,'Eating');hudMsg('Eating…')}else hudMsg('No food.');return}
  if(k==='h'){if(a.inv.meds>0){work(a,'selfheal',a.x,a.y,2,null,'Treating wounds');hudMsg('Patching yourself up…')}else hudMsg('No medkits.');return}
  if(k==='g'){const t=nearestTo(a,2.5,o=>o.kind==='h'&&!o.veh);if(!t){hudMsg('Nobody close enough.');return}if(a.inv.food<2){hudMsg('You need 2 food to give.');return}a.inv.food-=2;t.inv.food+=2;adjRel(t,a,.35);adjRel(a,t,.15);plog(t,'Was given food by '+a.name);V.say(t,'Thank you.');hudMsg('Gave food to '+t.first+'. They trust you more.');return}
  if(k==='r'){const t=nearestTo(a,2.5,o=>o.kind==='h'&&!o.veh);if(!t){hudMsg('Nobody close enough.');return}if(!t.aware)becomeAware(t,'was warned by '+a.name);
    if(a.group&&t.group===a.group){hudMsg(t.first+' is already with you.');return}
    if(t.group){hudMsg(t.first+' belongs to '+t.group.name+'. Press N to negotiate with them.');return}
    const r=rel(t,a)+.1+(t.inv.food===0?.15:0);
    if(r>.05){if(!a.group){makeGroup(a);a.group.follow=true}joinGroup(t,a.group);adjRel(t,a,.1);t.busy=false;V.say(t,'Lead the way.');hudMsg(t.first+' joined your group.');ev(t.name+' joined '+a.name+"'s group",'grp',t)}else{adjRel(t,a,-.05);V.say(t,'I don\'t know you.');hudMsg(t.first+" doesn't trust you enough. Try giving them food (G).")}return}
  if(k==='t'){const b=buildings[bldMap[(a.y|0)*W+(a.x|0)]];if(!b){hudMsg('Stand inside a building first.');return}if(!a.group)makeGroup(a);const g=a.group;if(g.shelter&&g.shelter.claim===g)g.shelter.claim=null;g.shelter=b;b.claim=g;b.overrun=0;g.follow=false;hudMsg(b.name+' is now your base. Your group will hold it.');return}
  if(k==='y'){if(!a.group){hudMsg('Recruit someone first (R).');return}a.group.follow=!a.group.follow;hudMsg(a.group.follow?'Your group will follow you.':'Your group will stay at the base.');return}
}
function playerShoot(wx,wy){const a=ctrl;if(!a||a.veh)return;let t=null,bd=1.6;for(const o of agents){if(o===a||o.kind==='d'||o.veh)continue;const d=Math.hypot(o.x-wx,o.y-wy);if(d<bd){bd=d;t=o}}
  if(!t){hudMsg('No target under the cursor.');return}if(!a.gun){hudMsg('You have no gun. Use Space to melee.');return}if(a.inv.ammo<=0){hudMsg('Out of ammo.');return}
  if(dist(a,t)>a.gun.range){hudMsg('Out of range ('+a.gun.range+' tiles).');return}if(a.atkT>0)return;
  if(!los(a.x,a.y,t.x,t.y)){hudMsg('No line of sight.');return}fire(a,t);if(t.kind==='h'){a.hostileT=60;if(t.group&&a.group)dipAdj(a.group,t.group,-.5);near(a.x,a.y,10,o=>{if(o.kind==='h'&&o!==a)adjRel(o,a,-.3)})}}

/* ---------------- init ---------------- */
function initWorld(cfg){
  CFG=cfg;RNG.seed(cfg.seed);
  agents=[];groups=[];piles=[];events=[];timeline=[];tracers=[];noises=[];simT=0;lastSample=0;broadcastDone=false;ended=false;ctrl=null;sel=null;peakZ=0;awareTotal=0;
  weather={k:'clear',t:RF(4,10)*HOUR};GS={trades:0,raids:0,carKills:0,harvested:0};REC.frames=[];REC.interval=2;REC.last=-1e9;
  genWorld();initPF();initGrid();populate();popInit=agents.length;startMin=cfg.start*60;lastDay=day();
  const ids=agents.map(a=>a.id);for(let k=0;k<Math.min(cfg.inf,agents.length);k++){const j=Math.floor(R()*ids.length);const a=agents[ids.splice(j,1)[0]];a.inf=1;a.infT=RF(CFG.incMin,Math.max(CFG.incMin,CFG.incMax))*HOUR*RF(.25,1);a.patientZero=true;a.stats.bitten=1;a.infAt=stamp();plog(a,'Carrying the infection (origin unknown)')}
  ev('Simulation begins: '+popInit+' residents, '+buildings.length+' buildings, '+vehicles.length+' vehicles. '+cfg.inf+' already carry the infection.','');
  buildGrid();sample();recordFrame();
}

/* ---------------- save / load ---------------- */
function rle(arr){let out=[],p=arr[0],n=0;for(let i=0;i<arr.length;i++){if(arr[i]===p)n++;else{out.push(p+'x'+n);p=arr[i];n=1}}out.push(p+'x'+n);return out.join(',')}
function unrle(s,n){const a=new Uint8Array(n);let i=0;for(const r of s.split(',')){const[v,c]=r.split('x').map(Number);a.fill(v,i,i+c);i+=c}return a}
const b64=u8=>{let s='';for(let i=0;i<u8.length;i+=8192)s+=String.fromCharCode.apply(null,u8.subarray(i,i+8192));return btoa(s)};
const unb64=s=>{const b=atob(s),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u};
function serialize(withReplay){
  const refA=x=>x?x.id:null;
  const ag=agents.map(a=>{const o={};for(const k in a){const v=a[k];if(['group','act','tgt','goal','path','trip','veh','raid','shelter','visit','rel','rt','log'].includes(k))continue;o[k]=v}
    o.group=refA(a.group);o.shelter=refA(a.shelter);o.visit=refA(a.visit);o.rel=[...a.rel].sort((p,q)=>Math.abs(q[1])-Math.abs(p[1])).slice(0,30);o.log=a.log.slice(0,25);return o});
  const st={v:3,cfg:CFG,rng:RNG.s,simT,startMin,W,H,tiles:rle(tiles),bar:[...barHP].map((v,i)=>v>0?[i,Math.round(v)]:null).filter(Boolean),
    buildings:buildings.map(b=>({...b,claim:refA(b.claim)})),fields:fields.map(f=>({...f,owner:refA(f.owner)})),
    vehicles:vehicles.map(v=>({...v,driver:null,pax:[],path:null,dest:null,group:refA(v.group)})),
    agents:ag,groups:groups.map(g=>({...g,leader:g.leader.id,members:g.members.map(m=>m.id),shelter:refA(g.shelter),veh:refA(g.veh),vehTarget:null,dip:[...g.dip]})),
    piles,events:events.slice(0,250),timeline,f:{broadcastDone,ended,peakZ,awareTotal,lastSample,weather,lastDay,GS,popInit},ctrl:ctrl?ctrl.id:null};
  if(withReplay&&REC.frames.length){const fr=REC.frames.length>500?REC.frames.filter((f,i)=>i%Math.ceil(REC.frames.length/500)===0):REC.frames;
    st.rec={interval:REC.interval,frames:fr.map(f=>({t:f.t,w:f.w,c:f.c,pos:b64(new Uint8Array(f.pos.buffer)),st:b64(f.st),gid:b64(new Uint8Array(f.gid.buffer)),vp:b64(new Uint8Array(f.vp.buffer)),vs:b64(f.vs)}))}}
  return st;
}
function deserialize(st){
  CFG=st.cfg;RNG.s=st.rng;simT=st.simT;startMin=st.startMin;W=st.W;H=st.H;tiles=unrle(st.tiles,W*H);barHP=new Float32Array(W*H);for(const[i,v]of st.bar)barHP[i]=v;
  buildings=st.buildings;bldMap=new Int16Array(W*H).fill(-1);for(const b of buildings)for(let y=b.y;y<b.y+b.h;y++)for(let x=b.x;x<b.x+b.w;x++)bldMap[y*W+x]=b.id;
  fields=st.fields;vehicles=st.vehicles;piles=st.piles;events=st.events;timeline=st.timeline;
  groups=st.groups.map(g=>({...g,dip:new Map(g.dip)}));
  agents=st.agents.map(o=>({...o,rel:new Map(o.rel),act:{t:'idle'},busy:false,path:null,trip:null,veh:null,raid:null,tgt:null,goal:null,thinkT:Math.random()}));
  for(const a of agents){a.group=a.group!=null?groups[a.group]:null;a.shelter=a.shelter!=null?buildings[a.shelter]:null;a.visit=a.visit!=null?buildings[a.visit]:null}
  for(const g of groups){g.leader=agents[g.leader];g.members=g.members.map(i=>agents[i]);g.shelter=g.shelter!=null?buildings[g.shelter]:null;g.veh=g.veh!=null?vehicles[g.veh]:null}
  for(const b of buildings)b.claim=b.claim!=null?groups[b.claim]:null;
  for(const f of fields)f.owner=f.owner!=null?groups[f.owner]:null;
  for(const v of vehicles)v.group=v.group!=null?groups[v.group]:null;
  const F=st.f;broadcastDone=F.broadcastDone;ended=F.ended;peakZ=F.peakZ;awareTotal=F.awareTotal;lastSample=F.lastSample;weather=F.weather;lastDay=F.lastDay;GS=F.GS;popInit=F.popInit;
  tracers=[];noises=[];sel=null;ctrl=st.ctrl!=null&&agents[st.ctrl].kind==='h'?agents[st.ctrl]:null;
  REC.frames=[];REC.interval=2;REC.last=-1e9;
  if(st.rec){REC.interval=st.rec.interval;REC.frames=st.rec.frames.map(f=>({t:f.t,w:f.w,c:f.c,sh:[],pos:new Int16Array(unb64(f.pos).buffer),st:unb64(f.st),gid:new Int16Array(unb64(f.gid).buffer),vp:new Int16Array(unb64(f.vp).buffer),vs:unb64(f.vs)}));REC.last=simT}
  computeCarOK();initPF();initGrid();buildGrid();
}
