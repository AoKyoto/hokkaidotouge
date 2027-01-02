import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as W from './world.js';
import { buildEnvironment } from './environment.js';
import { createGraphics } from './graphics.js';
import { buildJapan } from './japan.js';
import { createMenu, areaAt, TEXT } from './menu.js';
import { createSound } from './sound.js';
import { createSkidMarks } from './skid.js';
import { createNet, cleanCode, cleanName, MAX_PLAYERS } from './net.js';
import { createChat } from './chat.js';
import { createRemotes } from './remotes.js';
import { createBlinkers } from './lights.js';
import { createGarage, readyModel, CAR_NAMES, COLORS, PERFORMANCE } from './cars.js';

const mount=document.querySelector('#game');
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(65,innerWidth/innerHeight,.3,3000);
// Weak computers also skip antialiasing, which can only be chosen at start-up.
let savedGraphics;try{savedGraphics=localStorage.getItem('nr-graphics')}catch{}
const renderer=new THREE.WebGLRenderer({antialias:savedGraphics!=='potato', powerPreference:'high-performance'});
renderer.outputColorSpace=THREE.SRGBColorSpace;
mount.appendChild(renderer.domElement);

// Let the start-up screen paint before the world is built.
await new Promise(done=>requestAnimationFrame(()=>setTimeout(done,30)));
const env=buildEnvironment(scene);
const japan=buildJapan(scene,env);
const graphics=createGraphics(renderer,scene,camera,env);
const mat=(color,extra={})=>new THREE.MeshStandardMaterial({color,roughness:.8,...extra});
const unitBox=new THREE.BoxGeometry(1,1,1);

// ---------- Models ----------
// ---------- Loading screen ----------
let menu;
const loader=document.querySelector('#loader');
// The menu does not exist yet, so the loading screen reads the saved language itself.
const loadingText=(()=>{let saved;try{saved=localStorage.getItem('nr-language');}catch{}return (TEXT[saved]||TEXT.en).loading+'…';})();
document.querySelector('#loaderText').textContent=loadingText;
function loaded(){
 document.querySelector('#loaderFill').style.width='100%';
 document.querySelector('#loaderPercent').textContent='100%';
 loader.classList.add('hide');menu?.enable();
}
const manager=new THREE.LoadingManager();
manager.onProgress=(url,done,total)=>{
 const percent=Math.round(done/total*100)+'%',name=url.split('/').pop().replace(/_/g,' ').replace('.glb','');
 document.querySelector('#loaderFill').style.width=percent;
 document.querySelector('#loaderPercent').textContent=percent;
 document.querySelector('#loaderText').textContent=loadingText;
};
manager.onLoad=()=>setTimeout(loaded,400);
setTimeout(loaded,25000);   // never trap the player on the loading screen
const gltfLoader=new GLTFLoader(manager);
// Scale a model to a given length and put its wheels on the ground, centred.
function fit(model,length){
 model.updateMatrixWorld(true);
 const bounds=new THREE.Box3().setFromObject(model),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
 const inner=new THREE.Group();inner.add(model);inner.position.set(-center.x,-bounds.min.y,-center.z);
 const holder=new THREE.Group();holder.add(inner);holder.scale.setScalar(length/Math.max(size.x,size.y,size.z));
 return holder;
}
function dress(object,strength=1){
 object.traverse(o=>{if(!o.isMesh)return;o.castShadow=true;o.receiveShadow=true;if('envMapIntensity' in o.material)o.material.envMapIntensity=strength;});
}
// Glossy clear-coated paint for the player's car.
function clearcoat(model){
 model.traverse(o=>{
  if(!o.isMesh||!/^(Material|nothing\.|Material\.004)$/.test(o.material.name))return;
  const m=new THREE.MeshPhysicalMaterial();THREE.MeshStandardMaterial.prototype.copy.call(m,o.material);
  m.defines={STANDARD:'',PHYSICAL:''};m.clearcoat=1;m.clearcoatRoughness=.08;m.roughness=Math.min(m.roughness,.45);o.material=m;
 });
}
// Car models keep all wheels of one material in a single mesh. Split them into four
// wheels, each with its own pivot, so they can spin and the front pair can steer.
function rigWheels(model,pattern,frontSign){
 model.updateMatrixWorld(true);
 const parts=[];model.traverse(o=>{if(o.isMesh&&(typeof pattern==='function'?pattern(o):pattern.test(o.material.name)))parts.push(o)});
 if(!parts.length)return[];
 const all=new THREE.Box3();parts.forEach(p=>all.expandByObject(p));const mid=all.getCenter(new THREE.Vector3());
 const quads=[[],[],[],[]];
 for(const part of parts){
  const geo=part.geometry.index?part.geometry.toNonIndexed():part.geometry.clone();
  geo.applyMatrix4(part.matrixWorld);
  const pos=geo.attributes.position,buckets=[[],[],[],[]];
  for(let i=0;i<pos.count;i+=3){
   const x=(pos.getX(i)+pos.getX(i+1)+pos.getX(i+2))/3,z=(pos.getZ(i)+pos.getZ(i+1)+pos.getZ(i+2))/3;
   buckets[(x>mid.x?1:0)+(z>mid.z?2:0)].push(i,i+1,i+2);
  }
  buckets.forEach((ids,q)=>{
   if(!ids.length)return;
   const piece=new THREE.BufferGeometry();
   for(const [name,attr] of Object.entries(geo.attributes)){
    const data=[];for(const i of ids)for(let c=0;c<attr.itemSize;c++)data.push(attr[['getX','getY','getZ','getW'][c]](i));
    piece.setAttribute(name,new THREE.Float32BufferAttribute(data,attr.itemSize));
   }
   quads[q].push(new THREE.Mesh(piece,part.material));
  });
  part.removeFromParent();
 }
 return quads.map((meshes,q)=>{
  if(!meshes.length)return null;
  const box=new THREE.Box3();meshes.forEach(m=>{m.geometry.computeBoundingBox();box.union(m.geometry.boundingBox)});
  const center=box.getCenter(new THREE.Vector3()),pivot=new THREE.Group(),spin=new THREE.Group();
  pivot.position.copy(center);pivot.add(spin);
  for(const m of meshes){m.geometry.translate(-center.x,-center.y,-center.z);spin.add(m)}
  model.add(pivot);
  return{pivot,spin,radius:(box.max.y-box.min.y)/2,front:(q>=2?1:-1)===frontSign,driven:(q>=2?1:-1)!==frontSign};
 }).filter(Boolean);
}
// frontSign is the model's own forward axis; direction flips the spin to match it.
function turnWheels(wheels,scale,frontSign,speed,angle,dt){
 for(const w of wheels){
  w.spin.rotation.x+=frontSign*speed*dt/(w.radius*scale);
  if(w.front)w.pivot.rotation.y=-angle;
 }
}
function boxCar(color){
 const g=new THREE.Group();
 const body=new THREE.Mesh(new THREE.BoxGeometry(2,.7,4.3),mat(color));body.position.y=.75;g.add(body);
 const cabin=new THREE.Mesh(new THREE.BoxGeometry(1.6,.65,2),mat(0x263b49));cabin.position.set(0,1.4,.1);g.add(cabin);
 return g;
}

const headlights=new THREE.Group();
for(const x of [-.65,.65]){
 const lamp=new THREE.SpotLight(0xfff2d6,0,70,.48,.6,1.2);lamp.position.set(x,.75,-2.1);lamp.target.position.set(x,-.2,-20);headlights.add(lamp,lamp.target);
}
// The player's car comes from the garage; a plain box stands in while a model loads.
const car=new THREE.Group();car.rotation.order='YXZ';scene.add(car);
const standIn=boxCar(0xe8e8e4);car.add(standIn,headlights);
const sound=createSound();
const skids=createSkidMarks(scene);
const garage=createGarage(car,gltfLoader,{fit,dress,clearcoat,rigWheels});

// Japanese patrol car markings: a flashing red roof bar and police lettering on the doors.
const policeLamps=[0,1].map(()=>new THREE.MeshBasicMaterial({color:0xff1808}));
const policeSign=(()=>{
 const c=document.createElement('canvas');c.width=512;c.height=128;const g=c.getContext('2d');
 g.fillStyle='#f4f4ef';g.fillRect(0,0,512,128);g.fillStyle='#111';g.textAlign='center';g.textBaseline='middle';
 g.font='900 54px "Noto Serif JP",serif';g.fillText('北海道警察',256,42);g.font='900 44px Merriweather,serif';g.fillText('POLICE',256,98);
 const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;
 return new THREE.MeshStandardMaterial({map,roughness:.5});
})();
function addPoliceKit(view){
 const bar=new THREE.Group();bar.position.y=1.8;view.add(bar);
 const base=new THREE.Mesh(unitBox,mat(0x15171a));base.scale.set(1.35,.08,.42);bar.add(base);
 policeLamps.forEach((material,k)=>{const lamp=new THREE.Mesh(unitBox,material);lamp.scale.set(.55,.2,.36);lamp.position.set(k?.36:-.36,.13,0);bar.add(lamp);});
 const doors=[-1,1].map(side=>{const door=new THREE.Mesh(new THREE.PlaneGeometry(1.5,.38),policeSign);door.position.set(side*1,.72,.1);door.rotation.y=side*Math.PI/2;view.add(door);return door;});
 view.userData.kit={bar,doors};
}

// Traffic follows fixed loops in the left lane, waits for cars ahead and stops for the train.
const trafficFiles=['./toon_japan__nissan_silvia_s13.glb','./toon_japan__toyota_corolla_ae86.glb','./japanese_police_car_low_poly.glb','./toyota_supra_-_low_poly_reuploaded.glb'];
const traffic=[];
const trafficPlan=[[0,2],[1,3],[2,2],[3,6],[4,3],[5,3],[6,2]];
for(const state of W.placeTraffic(trafficPlan,W.START)){
 const i=traffic.length;
 const view=new THREE.Group(),body=new THREE.Group();body.add(boxCar([0x294d77,0xf0f0e8,0x22252a][i%3]));view.add(body);view.rotation.order='YXZ';scene.add(view);
 const model=i%7===6?2:i%4===1?3:i%2;   // 2 is the patrol car, 3 the Supra
 if(model===2)addPoliceKit(view);
 const blinkers=createBlinkers(view);blinkers.fit(body);
 traffic.push({state,view,body,wheels:[],scale:1,model,blinkers});
}
// Cars left in the coin parking, copied from the traffic models in different colours.
const parkedColours=[null,0xd8dade,0x1d2025,0xa8232a,0x2a5db0,0x5d8a6a],parkedPaints=new Map();
const parked=W.PARKED.map(spot=>{
 const view=new THREE.Group();view.add(boxCar(parkedColours[spot.colour]??0x8a8f96));
 view.position.set(spot.x,W.heightAt(spot.x,spot.z)+.03,spot.z);view.rotation.y=spot.heading;scene.add(view);
 return {view,spot};
});
function parkCars(template,type){
 for(const {view,spot} of parked.filter(p=>p.spot.type===type)){
  const copy=template.clone(true);
  copy.traverse(o=>{
   if(!o.isMesh)return;
   o.castShadow=false;
   const colour=parkedColours[spot.colour];
   if(colour===null||!/^(Paint|Main_Colour)$/.test(o.material.name))return;
   const key=o.material.uuid+colour;
   if(!parkedPaints.has(key)){const paint=o.material.clone();paint.color.set(colour);paint.map=null;parkedPaints.set(key,paint);}
   o.material=parkedPaints.get(key);
  });
  view.clear();view.add(copy);
 }
}
trafficFiles.forEach((url,type)=>gltfLoader.load(url,(gltf)=>{
 const {model,wheels}=type===3?readyModel('supra',gltf):{model:gltf.scene,wheels:/^(tire|disk|rims)$/i};
 if(url.includes('police')){
  // This file holds two cars side by side; keep one.
  model.updateMatrixWorld(true);
  const extra=[];model.traverse(o=>{if(o.isMesh&&new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).x>0)extra.push(o)});
  extra.forEach(o=>o.removeFromParent());
 }
 for(const w of rigWheels(model,wheels,-1)){w.pivot.name='wheel';w.pivot.userData={radius:w.radius,front:w.front};}
 const template=fit(model,4.3);dress(template);
 parkCars(template,type);
 for(const vehicle of traffic.filter(v=>v.model===type)){
  const copy=template.clone(true);
  vehicle.wheels=[];copy.traverse(o=>{if(o.name==='wheel')vehicle.wheels.push({pivot:o,spin:o.children[0],...o.userData})});
  vehicle.scale=copy.scale.x;vehicle.blinkers.fit(copy);
  vehicle.body.clear();vehicle.body.add(copy);
  if(type===2){
   // Sit the light bar and door markings on the real model.
   const size=new THREE.Box3().setFromObject(template).getSize(new THREE.Vector3()),kit=vehicle.view.userData.kit;
   kit.bar.position.y=size.y+.08;for(const [k,door] of kit.doors.entries())door.position.x=(k?1:-1)*(size.x/2-.02);
  }
 }
},undefined,error=>console.warn('Traffic model unavailable:',url,error)));
const train={...W.TRAIN};

// Road signs from the sign pack. Plain posts stand in until the large file arrives.
const signViews=W.SIGNS.map(sign=>{
 const g=new THREE.Group();g.position.set(sign.x,W.heightAt(sign.x,sign.z),sign.z);g.rotation.y=sign.yaw;
 const post=new THREE.Mesh(unitBox,mat(0xc9ccc8));post.scale.set(.1,3,.1);post.position.y=1.5;g.add(post);
 scene.add(g);return g;
});
gltfLoader.load('./japanese_road_signs_28_road_signs_and_more.glb',(gltf)=>{
 gltf.scene.updateMatrixWorld(true);
 const templates={};
 W.SIGNS.forEach((sign,i)=>{
  if(!(sign.type in templates)){
   const source=gltf.scene.getObjectByName(sign.type);
   if(!source){console.warn('Sign not found in pack:',sign.type);templates[sign.type]=null;return;}
   const copy=source.clone(true);
   source.matrixWorld.decompose(copy.position,copy.quaternion,copy.scale);
   const small=[];copy.traverse(o=>{if(o.isMesh&&/fix/i.test(o.material.name))small.push(o)});
   small.forEach(o=>o.removeFromParent());   // skip tiny bolts and clamps to save draw calls
   copy.updateMatrixWorld(true);
   const box=new THREE.Box3().setFromObject(copy),center=box.getCenter(new THREE.Vector3());
   copy.position.sub(new THREE.Vector3(center.x,box.min.y,center.z));
   const template=new THREE.Group();template.add(copy);template.scale.setScalar(1.4);templates[sign.type]=template;
  }
  if(templates[sign.type]){signViews[i].clear();signViews[i].add(templates[sign.type].clone(true));dress(signViews[i]);}
 });
},undefined,error=>console.warn('Sign pack unavailable:',error));

gltfLoader.load('./vending_machine2k_retro-futuristic.glb',(gltf)=>{
 const spot=W.VENDING[0],holder=fit(gltf.scene,2.5);holder.position.set(spot.x,W.heightAt(spot.x,spot.z),spot.z);holder.rotation.y=spot.yaw;dress(holder);scene.add(holder);
},undefined,error=>console.warn('Vending machine unavailable:',error));

// ---------- Minimap ----------
const map=document.createElement('canvas');map.width=map.height=180;
map.id='map';map.style.cssText='position:fixed;right:18px;top:118px;width:150px;height:150px;border-radius:10px;background:#0b1a22b0;pointer-events:none';
document.body.appendChild(map);
const mapCtx=map.getContext('2d');
// The map stays centred on the car.
const mapX=x=>90+(x-player.x)*.36,mapY=z=>90+(z-player.z)*.36;
function drawMap(){
 mapCtx.clearRect(0,0,180,180);mapCtx.strokeStyle='#cfd8dc';mapCtx.lineWidth=2;mapCtx.beginPath();
 for(const [ax,az,bx,bz] of W.SEGMENTS){mapCtx.moveTo(mapX(ax),mapY(az));mapCtx.lineTo(mapX(bx),mapY(bz));}
 mapCtx.stroke();
 mapCtx.strokeStyle='#e8b04a';mapCtx.beginPath();mapCtx.moveTo(mapX(W.RAIL_X),0);mapCtx.lineTo(mapX(W.RAIL_X),180);mapCtx.stroke();
 mapCtx.fillStyle='#7ec8ff';for(const {state} of traffic)mapCtx.fillRect(mapX(state.x)-2,mapY(state.z)-2,4,4);
 for(const [id,friend] of remotes.cars){if(!friend.state)continue;mapCtx.fillStyle=remotes.color(id);mapCtx.beginPath();mapCtx.arc(mapX(friend.state.x),mapY(friend.state.z),4,0,7);mapCtx.fill();}
 mapCtx.save();mapCtx.translate(90,90);mapCtx.rotate(-player.heading);mapCtx.fillStyle='#ff5545';
 mapCtx.beginPath();mapCtx.moveTo(0,-7);mapCtx.lineTo(5,5);mapCtx.lineTo(-5,5);mapCtx.fill();mapCtx.restore();
}

// ---------- Menu, controls and HUD ----------
const player={...W.START,speed:0,wheelAngle:0,isPlayer:true};
let cameraMode=0;const keys={};
// Touch controls: a draggable virtual steering wheel plus floating pedals.
const touch = { throttle: false, brake: false, steer: 0, pointer: null, centerX: 0, centerY: 0, angle: 0 };
const touchHud = document.createElement('div'); touchHud.id = 'mobileControls';
touchHud.innerHTML = `
  <div class="steering-area">
    <div class="steering-wheel" id="steeringWheel" role="slider" aria-label="Steering" aria-valuemin="-100" aria-valuemax="100" aria-valuenow="0"><span class="wheel-hub">EH</span></div>
    <div class="steer-buttons"><button class="touch-pedal" id="touchLeft" type="button" aria-label="Steer left">◀</button><button class="touch-pedal" id="touchRight" type="button" aria-label="Steer right">▶</button></div>
  </div>
  <div class="pedals"><button class="touch-pedal drift-pedal" id="touchDrift" type="button">HAND<br>BRAKE</button><button class="touch-pedal brake-pedal" id="touchBrake" type="button">BRAKE<br><small>REVERSE</small></button><button class="touch-pedal gas-pedal" id="touchGas" type="button">GAS</button></div>`;
document.body.appendChild(touchHud);

// Detect touch-first devices and select the matching control scheme automatically.
const mobileDevice = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
document.documentElement.classList.toggle('touch-device', mobileDevice);
touchHud.style.display = mobileDevice ? 'flex' : 'none';
const deviceIndicator = document.createElement('div');
deviceIndicator.id = 'deviceIndicator';
deviceIndicator.style.cssText = 'position:fixed;left:24px;top:82px;z-index:6;padding:6px 9px;border:1px solid #ffffff66;border-radius:3px;background:#14232c88;color:#fff;font:700 9px Arial,sans-serif;letter-spacing:1px;text-shadow:0 1px 4px #000;pointer-events:none';
document.body.appendChild(deviceIndicator);
const steeringWheel = document.querySelector('#steeringWheel');
function setTouchSteer(value) {
  touch.steer = Math.max(-1, Math.min(1, value));
  steeringWheel.style.setProperty('--wheel-turn', (touch.steer * 135) + 'deg');
  steeringWheel.setAttribute('aria-valuenow', String(Math.round(touch.steer * 100)));
}
steeringWheel.addEventListener('pointerdown', e => {
  e.preventDefault(); touch.pointer = e.pointerId; steeringWheel.setPointerCapture(e.pointerId);
  const r = steeringWheel.getBoundingClientRect(); touch.centerX = r.left + r.width / 2; touch.centerY = r.top + r.height / 2;
  const a = Math.atan2(e.clientY - touch.centerY, e.clientX - touch.centerX); touch.angle = a; setTouchSteer(Math.sin(a));
});
steeringWheel.addEventListener('pointermove', e => {
  if (touch.pointer !== e.pointerId) return;
  const dx = e.clientX - touch.centerX, dy = e.clientY - touch.centerY;
  setTouchSteer(Math.max(-1, Math.min(1, dx / 64)));
});
function releaseSteering(e) { if (touch.pointer !== e.pointerId) return; touch.pointer = null; setTouchSteer(0); }
steeringWheel.addEventListener('pointerup', releaseSteering);
steeringWheel.addEventListener('pointercancel', releaseSteering);
function bindPedal(id, property) {
  const el = document.querySelector(id);
  const down = e => { e.preventDefault(); el.setPointerCapture(e.pointerId); touch[property] = true; el.classList.add('pressed'); };
  const up = () => { touch[property] = false; el.classList.remove('pressed'); };
  el.addEventListener('pointerdown', down); el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
}
bindPedal('#touchDrift', 'handbrake'); bindPedal('#touchGas', 'throttle'); bindPedal('#touchBrake', 'brake');
bindPedal('#touchLeft', 'left'); bindPedal('#touchRight', 'right');
const text=(id,value)=>{const el=document.querySelector(id);if(el.textContent!==value)el.textContent=value};
const releaseKeys=()=>{for(const key in keys)keys[key]=false;touch.throttle=touch.brake=touch.handbrake=touch.left=touch.right=false;setTouchSteer(0);touch.pointer=null;for(const b of touchHud.querySelectorAll('.pressed'))b.classList.remove('pressed');};
// In multiplayer each player gets their own spot, a short gap up the road.
const resetCar=()=>Object.assign(player,W.START,{z:W.START.z-net.slot*12,speed:0,wheelAngle:0,slip:0});
// What each tuning level does to the car.
function applyTune(){
 const pick=(key,values)=>values[['stock','sport','race'].indexOf(menu.state[key])];
 const special=PERFORMANCE[menu.state.car];
 player.tune={power:pick('engine',[1,1.3,1.65])*(special?.power??1),max:special&&pick('engine',special.kmh)/3.6,top:pick('engine',[1,1.12,1.27]),brake:pick('brakes',[1,1.25,1.5]),grip:pick('grip',[1,1.2,1.4]),drift:pick('drift',[1,1.2,1.45])};
}
// ---------- Multiplayer ----------
const remotes=createRemotes(scene,{fit,dress,clearcoat,rigWheels},turnWheels);
const net=createNet({
 onChange(){updateRoom();if(menu?.open)menu.draw();},
 // Line up along the road so nobody lands on top of anyone else.
 onJoined(){resetCar();},
 onChat(id,name,words){chat.add(name,words,id);},
 onArrive(id,name){chat.show(true);chat.add(null,`${name} ${menu.text.cameIn}`);},
 onLeft(id,name){chat.add(null,`${name} ${menu.text.wentOut}`);}
});
let playerName='';try{playerName=cleanName(localStorage.getItem('nr-name'))}catch{}
const chat=createChat({text:()=>menu.text,color:id=>remotes.color(id),onSend:words=>net.say(words),onOpen:releaseKeys});
const roomBadge=document.createElement('div');roomBadge.id='room';roomBadge.hidden=true;document.body.appendChild(roomBadge);
function updateRoom(){
 roomBadge.hidden=!net.count;
 chat.show(!!net.count);chat.label();
 if(net.count)roomBadge.textContent=`${menu.text.room} ${net.code} · ${net.count}/${MAX_PLAYERS}`;
}
// A timer rather than the drawing loop, so a hidden tab still keeps its place in the game.
setInterval(()=>{
 if(!net.count)return;
 const look=menu.state;
 net.publish({name:playerName,x:player.x,z:player.z,heading:player.heading,speed:menu.open?0:player.speed,steer:menu.open?0:steerView,slip:player.slip||0,signal,
  car:look.car,paint:look.paint,rims:look.rims,wing:look.wing,glow:look.glow});
},66);
let typedCode='';
// Tell the others straight away when the page is closed.
addEventListener('pagehide',()=>net.leave());
function multiplayerPanel({card,add,t}){
 const note=(words,kind='menu-note')=>card.insertAdjacentHTML('beforeend',`<p class="${kind}">${words}</p>`);
 const nameBox=document.createElement('input');nameBox.className='menu-code menu-name';nameBox.dataset.key='name';nameBox.maxLength=16;nameBox.value=playerName;
 nameBox.placeholder=t.yourName;nameBox.setAttribute('aria-label',t.yourName);nameBox.autocomplete='nickname';nameBox.spellcheck=false;
 nameBox.addEventListener('input',()=>{playerName=cleanName(nameBox.value);try{localStorage.setItem('nr-name',playerName)}catch{}});
 card.appendChild(nameBox);
 if(net.status==='off'){
  note(t.mpHelp);
  if(net.error)note(t[net.error],'menu-error');
  add(t.host,()=>net.host(),'primary','host');
  const input=document.createElement('input');input.className='menu-code';input.dataset.key='code';input.maxLength=5;input.value=typedCode;
  input.placeholder=t.enterCode;input.setAttribute('aria-label',t.enterCode);input.autocomplete='off';input.spellcheck=false;
  input.addEventListener('input',()=>{typedCode=input.value=cleanCode(input.value);});
  input.addEventListener('keydown',e=>{if(e.key==='Enter')net.join(typedCode);});
  card.appendChild(input);
  add(t.join,()=>net.join(typedCode),'','join');
 }else if(net.status==='connecting'){
  note(t.connecting);
  add(t.cancel,()=>net.leave(),'','leave');
 }else{
  note(net.status==='hosting'?t.share:t.joined);
  card.insertAdjacentHTML('beforeend',`<div class="room-code">${net.code}</div>`);
  note(`${t.players}: ${net.count} / ${MAX_PLAYERS}`);
  const list=document.createElement('ul');list.className='menu-players';card.appendChild(list);
  for(const id of [net.slot,...net.players.keys()].sort()){
   const item=document.createElement('li');item.style.borderColor=remotes.color(id);
   item.textContent=id===net.slot?`${playerName||'P'+(id+1)} (${t.you})`:net.nameOf(id);list.appendChild(item);
  }
  add(t.copy,()=>navigator.clipboard?.writeText(net.code),'','copy');
  add(t.play,()=>menu.show(false),'primary','drive');
  add(t.leaveRoom,()=>net.leave(),'','leave');
 }
}
function applyTime(){graphics.setTime(menu.state.time);for(const l of headlights.children)if(l.isSpotLight)l.intensity=graphics.lamps>.9?220:0;}
const LEVELS=['100','75','50','25','0'];
const applyVolume=()=>sound.levels({master:menu.state.volume/100,car:menu.state.carVol/100,train:menu.state.trainVol/100,nature:menu.state.natureVol/100});
const applySteering=()=>{releaseKeys();touchHud.classList.toggle('use-buttons',menu.state.steering==='buttons');};
menu=createMenu({
 settings:{...(mobileDevice&&{steering:['wheel',['wheel','buttons']]}),language:['en',['en','ja','es']],graphics:['medium',['potato','low','medium','high']],view:['auto',['auto','near','far']],auto:['on',['on','off']],time:['day',['day','evening','night']],sound:['on',['on','off']],volume:['100',LEVELS],carVol:['100',LEVELS],trainVol:['100',LEVELS],natureVol:['100',LEVELS],
  car:['integra',Object.keys(CAR_NAMES)],paint:['factory',['factory',...Object.keys(COLORS).filter(c=>c!=='gold')]],
  rims:['factory',['factory','silver','black','gold','white','red']],wing:['off',['off','on']],glow:['off',['off','blue','pink','green','purple','red','yellow']],
  engine:['stock',['stock','sport','race']],brakes:['stock',['stock','sport','race']],grip:['stock',['stock','sport','race']],drift:['stock',['stock','sport','race']],ride:['stock',['stock','dropped','slammed']]},
 pages:{garage:['car','paint','rims','wing','glow'],tuning:['engine','brakes','grip','drift','ride'],audio:['sound','volume','carVol','trainVol','natureVol']},names:{...CAR_NAMES,...Object.fromEntries(LEVELS.map(v=>[v,v+'%']))},panels:{multiplayer:multiplayerPanel},
 onChange(key,value){
  if(key==='graphics'){graphics.setQuality(value);applyTime();}
  if(key==='time')applyTime();
  if(key==='view')graphics.setView(value);
  if(key==='sound')sound.mute(value==='off');
  applyVolume();
  if(key==='steering')applySteering();
  if(key==='car'){garage.select(value);applyTune();}
  if(['engine','brakes','grip','drift'].includes(key))applyTune();
  if(['paint','rims','wing','glow'].includes(key))garage.style({[key]:value});
  updateLanguage();
 },
 onPlay(){releaseKeys();frames=0;frameTime=0;},
 onReset:resetCar
});
function updateLanguage(){
 const t=menu.text;
 text('#locationSub',CAR_NAMES[menu.state.car].toUpperCase());
 text('#brandName',t.title);
 text('#brandSub',menu.state.language==='ja'?'EBETSU HORIZON':'江別ホライズン');
 text('#helpText',t.help);
 text('#cameraLabel',cameraMode?t.cockpit:t.chase);
 text('#deviceIndicator',mobileDevice?t.mobile:t.desktop);
 text('#touchGas',t.gas);text('#touchDrift',t.handbrake);
 document.querySelector('#touchBrake').innerHTML=`${t.brakePedal}<br><small>${t.reverse}</small>`;
 for(const [id,label] of [['#touchLeft',t.steerLeft],['#touchRight',t.steerRight]])document.querySelector(id).setAttribute('aria-label',label);
 steeringWheel.setAttribute('aria-label',t.steering);
 updateRoom();
}
addEventListener('keydown',e=>{
 // Typing a name, a code or a message must not drive the car.
 if(e.target instanceof HTMLInputElement&&e.key!=='Escape')return;
 const key=e.key.toLowerCase();
 if(key==='escape'&&!e.repeat){releaseKeys();menu.show(!menu.open);return;}
 if(menu.open)return;
 if(key==='enter'&&net.count&&!(e.target instanceof HTMLButtonElement)){e.preventDefault();chat.open();return;}
 if(['arrowup','arrowdown','arrowleft','arrowright',' '].includes(key))e.preventDefault();keys[key]=true;
 if(e.repeat)return;
 if(key==='c'){cameraMode=1-cameraMode;updateLanguage();}
 if(key==='t'){const a=['day','evening','night'];menu.set('time',a[(a.indexOf(menu.state.time)+1)%3]);}
 if(key==='g'){const a=['potato','low','medium','high'];menu.set('graphics',a[(a.indexOf(menu.state.graphics)+1)%4]);}
 if(key==='r')resetCar();
 if(key==='q')indicate(-1);
 if(key==='e')indicate(1);
 if(key==='h')indicate(2);
 if(key==='m')menu.set('sound',menu.state.sound==='on'?'off':'on');
});
// Which way a traffic car is about to turn: -1 left, 1 right, 0 straight.
function turnSignal(s){
 const path=W.ROUTES[s.route],p=path[s.next],q=path[(s.next+1)%path.length];
 if(!p[2]||Math.hypot(p[0]-s.x,p[1]-s.z)>30)return 0;
 const next=Math.atan2(p[0]-q[0],p[1]-q[1]),turn=Math.atan2(Math.sin(next-s.heading),Math.cos(next-s.heading));
 return Math.abs(turn)<.5?0:turn>0?-1:1;
}
// The player's indicator, and where the car pointed when it was switched on.
let signal=0,signalFrom=0;
const indicate=way=>{signal=signal===way?0:way;signalFrom=player.heading;};
// Auto optimize: if the frame rate stays low while driving, step the graphics down.
let frames=0,frameTime=0,noticeTimer,shortFrames=0,shortTime=0;
function watchFrameRate(seconds){
 if(menu.open||document.hidden||seconds>1)return;
 shortFrames++;shortTime+=seconds;
 if(shortTime>1){graphics.adapt(shortFrames/shortTime);shortFrames=shortTime=0;}
 if(menu.state.auto!=='on')return;
 frames++;frameTime+=seconds;
 if(frameTime<5)return;
 const fps=frames/frameTime;frames=0;frameTime=0;
 if(menu.state.graphics==='potato'||fps>=(menu.state.graphics==='low'?28:38))return;
 menu.set('graphics',{high:'medium',medium:'low',low:'potato'}[menu.state.graphics]);
 const notice=document.querySelector('#notice');notice.textContent=menu.text.lowered;notice.hidden=false;
 clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>notice.hidden=true,4000);
}
addEventListener('keyup',e=>keys[e.key.toLowerCase()]=false);
addEventListener('blur',releaseKeys);
graphics.setQuality(menu.state.graphics);graphics.setView(menu.state.view);applyTime();updateLanguage();menu.draw();
if(loader.classList.contains('hide'))menu.enable();
sound.mute(menu.state.sound==='off');applyVolume();applySteering();
garage.style(menu.state);garage.select(menu.state.car);applyTune();

// ---------- Loop ----------
const clock=new THREE.Clock();
// Suspension and camera state.
let camYaw=player.heading,camSwing=0,steerView=0,lastHeading=player.heading,lastSpeed=0,roll=0,dive=0,shake=0,spin=0,reverseView=0;
function animate(){requestAnimationFrame(animate);const seconds=clock.getDelta(),dt=Math.min(seconds,.04);watchFrameRate(seconds);
 if(!menu.open)W.stepTrain(train,dt);
 japan.update(train,clock.elapsedTime,dt);
 remotes.update(net.players,dt,clock.elapsedTime,camera);
 const friends=remotes.states;
 const carriages=W.trainCircles(train),states=[player,...traffic.map(t=>t.state),...friends];
 for(const vehicle of traffic){
  const s=vehicle.state;
  if(!menu.open)W.stepTraffic(s,dt,states,train);
  vehicle.view.visible=Math.hypot(s.x-camera.position.x,s.z-camera.position.z)<(menu.state.graphics==='potato'?120:300);
  const dx=-Math.sin(s.heading)*1.5,dz=-Math.cos(s.heading)*1.5,nose=W.heightAt(s.x+dx,s.z+dz),tail=W.heightAt(s.x-dx,s.z-dz);
  vehicle.view.position.set(s.x,(nose+tail)/2+.03,s.z);vehicle.view.rotation.set(Math.atan2(nose-tail,3),s.heading,0);
  if(vehicle.view.visible){vehicle.blinkers.set(turnSignal(s),clock.elapsedTime);}
  if(vehicle.view.visible)turnWheels(vehicle.wheels,vehicle.scale,-1,menu.open?0:s.speed,0,dt);
 }
 for(const {view,spot} of parked)view.visible=Math.hypot(spot.x-camera.position.x,spot.z-camera.position.z)<(menu.state.graphics==='potato'?70:170);
 policeLamps.forEach((material,k)=>material.color.set((Math.floor(clock.elapsedTime*5)+k)%2?0xff1808:0x4a0804));
 const input={
  handbrake:keys[' ']||touch.handbrake,throttle:keys.w||keys.arrowup||touch.throttle,brake:keys.s||keys.arrowdown||touch.brake,
  steer:Math.max(-1,Math.min(1,(keys.d||keys.arrowright?1:0)-(keys.a||keys.arrowleft?1:0)+(touch.right?1:0)-(touch.left?1:0)+touch.steer))
 };
 if(!menu.open)W.stepCar(player,input,dt,[...states.slice(1),...carriages]);
 const hit=menu.open?0:player.impact||0;
 if(hit>2){sound.crash(hit);shake=Math.min(1,hit/18);}
 const ease=rate=>1-Math.exp(-rate*dt);
 steerView+=((menu.open?0:input.steer)-steerView)*ease(22);
 const turn=Math.atan2(Math.sin(player.heading-lastHeading),Math.cos(player.heading-lastHeading));lastHeading=player.heading;
 const yawRate=Math.abs(turn)<.5&&dt>0?turn/dt:0,accel=dt>0?(player.speed-lastSpeed)/dt:0;lastSpeed=player.speed;
 // The rear (driven) wheels spin up on a hard launch.
 spin=!menu.open&&input.throttle&&!input.brake&&player.speed>=0&&player.speed<8?8-player.speed:0;
 const slip=Math.max(Math.abs(player.slip||0)*2.5,input.handbrake&&Math.abs(player.speed)>5?.6:0,spin/14,Math.abs(yawRate*player.speed)/22-.35,input.brake&&player.speed>12?.5:0);
 // Marks appear while drifting, on a wheelspin launch and under hard braking.
 if(!menu.open)skids.update(player,Math.abs(player.slip||0)>.1||(input.handbrake&&Math.abs(player.speed)>4)||spin>2.5||(input.brake&&player.speed>16));
 const place=W.soundscape(player,train);
 if(['city','newcity','highway'].includes(areaAt(player.x,player.z)))place.verge*=.2;else place.verge=Math.max(place.verge,.4);
 sound.update({speed:player.speed,throttle:!!input.throttle,slip,quiet:menu.open||document.hidden,place,train});
 const sin=Math.sin(player.heading),cos=Math.cos(player.heading);
 // The car sits on the terrain and tilts with it.
 const ground=(x,z)=>W.heightAt(x,z);
 const front=ground(player.x-sin*1.4,player.z-cos*1.4),back=ground(player.x+sin*1.4,player.z+cos*1.4);
 const left=ground(player.x-cos*.8,player.z+sin*.8),right=ground(player.x+cos*.8,player.z-sin*.8);
 const y=(front+back)/2,pitch=Math.atan2(front-back,2.8);
 car.position.set(player.x,y+.04,player.z);car.rotation.set(pitch,player.heading,Math.atan2(right-left,1.6));
 // Front wheels show the steering clearly, even when the real angle is small at speed.
 standIn.visible=!garage.ready;
 // The indicator cancels itself once the turn is done.
 if(Math.abs(signal)===1&&Math.abs(input.steer)<.1&&Math.abs(Math.atan2(Math.sin(player.heading-signalFrom),Math.cos(player.heading-signalFrom)))>1)signal=0;
 garage.lights(signal,clock.elapsedTime);
 turnWheels(garage.wheels.filter(w=>!w.driven),garage.scale,garage.frontSign,menu.open?0:player.speed,steerView*.62,dt);
 turnWheels(garage.wheels.filter(w=>w.driven),garage.scale,garage.frontSign,menu.open?0:input.handbrake?0:player.speed+spin,0,dt);
 shake*=Math.exp(-5*dt);
 {
  roll+=(THREE.MathUtils.clamp(yawRate*player.speed*.005,-.075,.075)-roll)*ease(6);
  dive+=(THREE.MathUtils.clamp(-accel*.0028,-.035,.055)-dive)*ease(6);
  const rough=W.distanceToRoad(player.x,player.z)>W.ROAD_HALF?.035:.007;
  const bump=Math.sin(clock.elapsedTime*23)*rough*Math.min(1,Math.abs(player.speed)/10);
  garage.lean(dive+Math.sin(clock.elapsedTime*40)*shake*.05,roll,bump,{stock:0,dropped:.06,slammed:.11}[menu.state.ride]);
 }
 if(menu.open){
  // Home screen: a slow circle around the car.
  const a=player.heading+2.4+clock.elapsedTime*.08;
  camera.position.set(player.x+Math.sin(a)*9,y+2.6,player.z+Math.cos(a)*9);camera.lookAt(player.x,y+1,player.z);
 }else if(cameraMode===0){
  // Chase camera: fixed distance, but it trails the car in turns so the front tyres show.
  let behind=Math.atan2(Math.sin(player.heading-(player.slip||0)*.5-camYaw),Math.cos(player.heading-(player.slip||0)*.5-camYaw));
  if(Math.abs(behind)>1.5)behind=0,camYaw=player.heading;       // reset or teleport
  camYaw+=behind*ease(4.5);
  camSwing+=(steerView*.38-camSwing)*ease(3.5);
  // In reverse the camera swings round to face the front of the car.
  reverseView+=((player.speed<-.3?1:0)-reverseView)*ease(6);
  const a=camYaw+camSwing+reverseView*Math.PI,s=Math.sin(a),c=Math.cos(a);
  const cx=player.x+s*7.8,cz=player.z+c*7.8,jolt=()=>(Math.random()-.5)*shake*.7;
  camera.position.set(cx+jolt(),Math.max(y+3.1+(back-y)*.8,W.heightAt(cx,cz)+1.6)+jolt(),cz+jolt());
  camera.lookAt(player.x-s*3,y+.9+(front-y)*.8,player.z-c*3);
 }else{camera.position.set(player.x,y+1.4,player.z);camera.rotation.set(pitch,player.heading,0,'YXZ');}
 text('#speed',String(Math.round(Math.abs(player.speed)*3.6)).padStart(3,'0'));
 text('#gear',player.speed<-.3?'R':player.speed>.3?'D':'N');
 const area=menu.text.areas[areaAt(player.x,player.z)];text('#locationMain',area);
 drawMap();graphics.moving(Math.abs(player.speed));graphics.render(car.position,clock.elapsedTime);
}
animate();
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();graphics.resize()});
