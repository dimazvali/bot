import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {createFog} from '../logic/fog.mjs'
import {threeFog} from '../logic/three-fog.mjs'
const {map,rules,icons,bytes}=DATA
const $=id=>document.getElementById(id), say=t=>$('msg').textContent=t, screen=$('screen'),mini=$('mini'),ctx=mini.getContext('2d')
const initial=JSON.stringify(map.actors),dogs=map.actors.slice(0,3),W=map.columns,H=map.rows
const fog=createFog(map,rules.fog),adapter=threeFog(T,map,fog)
const scene=new T.Scene(),camera=new T.OrthographicCamera(-20,20,15,-15,.1,2100),renderer=new T.WebGLRenderer({canvas:screen,antialias:true})
scene.background=new T.Color(0x122536);renderer.setPixelRatio(Math.min(devicePixelRatio,1.7))
const sun=new T.DirectionalLight(0xffe5bf,2.31);sun.position.set(32,45,16)
scene.add(new T.HemisphereLight(0xfff5e4,0xa1afcd,1.57),sun)
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
renderer.shadowMap.autoUpdate=false;sun.castShadow=true;sun.shadow.mapSize.set(2048,2048)
sun.shadow.bias=-.00012;sun.shadow.normalBias=.037;scene.add(sun.target)
let heading=157
const jumps=new Map()
for(const {cells:[a,b]} of map.links){jumps.set(a[0]+W*a[1],b);jumps.set(b[0]+W*b[1],a)}
const types=new Uint8Array(W*H)
for(const [k,name] of ['park','street','avenue'].entries())for(const id of map.surface[name])types[id]=k+1
const img=ctx.createImageData(W,H)
const palette=[[216,190,155],[133,163,103],[137,150,161],[54,85,104],[147,92,66],[60,83,96],[13,32,43]]
let seen=0
function refreshMini(){
 seen=0
 for(let i=0;i<W*H;i++){
  let s=fog.values[i];if(s)seen++
  const id=!inspect&&s!==2?(s?5:6):map.grid[Math.floor(i/W)][i%W]?4:types[i]
  const c=palette[id],j=i*4
  img.data[j]=c[0];img.data[j+1]=c[1];img.data[j+2]=c[2];img.data[j+3]=255
 }
}

const loader=new GLTFLoader(),assets={},units=new Map(),focus=new T.Vector3(13,0,34),ray=new T.Raycaster(),floor=new T.Plane(new T.Vector3(0,1,0),0),p=new T.Vector3()
const clamp=T.MathUtils.clamp
let sel=0,inspect=true,boost=0,height=24,busy=false,tick=0,cancel=0,dirty=true
let buttons=[],batches=[]
const moving=new Set()
function point(x,z){return new T.Vector3(x+.5,0,z+.5)}
function disk(c,r=.72){
 const m=new T.Mesh(new T.RingGeometry(r-.112,r,32),new T.MeshBasicMaterial({color:c,depthTest:false,transparent:true,opacity:.92}))
 m.rotation.x=-Math.PI/2;m.renderOrder=4;scene.add(m);return m
}
const shadowGeometry=new T.CircleGeometry(.72,24)
const shadowMaterial=new T.MeshBasicMaterial({transparent:true,opacity:.23,color:0x211a24,depthWrite:false})
const cursor=disk('#fff9e5',.486);cursor.visible=false
function drawMini(){
 ctx.putImageData(img,0,0)
 ctx.fillStyle='#64f4b4'
 for(const e of map.exits)for(const [x,z] of e.cells)ctx.fillRect(x-3,z-3,7,7)
 for(const a of map.actors){
  if(!inspect&&!fog.visible(...a.cell))continue
  ctx.fillStyle=rules.dogs[a.id]?.color||'#f25537'
  ctx.fillRect(a.cell[0]-4,a.cell[1]-4,9,9)
 }
 ctx.strokeStyle='#fff7d7';ctx.lineWidth=4;ctx.beginPath()
 for(const [x,y] of [[-1,1],[1,1],[1,-1],[-1,-1],[-1,1]]){
   ray.setFromCamera({x,y},camera);ray.ray.intersectPlane(floor,p);ctx.lineTo(p.x,p.z)
 }ctx.stroke()
 $('counter').textContent=inspect?'Обзор проспекта':'Открыто '+(100*seen/(W*H)).toFixed(2).replace('.',',')+' %'
}
function view(){
 const ratio=innerWidth/innerHeight
 camera.top=height/2;camera.bottom=-height/2;camera.left=-height*ratio/2;camera.right=-camera.left
 focus.x=clamp(focus.x,0,W);focus.z=clamp(focus.z,0,H)
 const angle=heading*Math.PI/180, high=height>165?3.25:(inspect?1.19:1.85)
 camera.position.copy(focus).add(new T.Vector3(248*Math.sin(angle),248*high,248*Math.cos(angle)));
 sun.target.position.copy(focus);sun.position.copy(focus).add(new T.Vector3(-46,94,-33))
 const radius=clamp(height*1.35,44,360)
 Object.assign(sun.shadow.camera,{top:radius,bottom:-radius,left:-radius,right:radius,near:.1,far:415})
 sun.shadow.camera.updateProjectionMatrix();renderer.shadowMap.needsUpdate=true;
 camera.lookAt(focus);camera.updateProjectionMatrix();camera.updateMatrixWorld()
 drawMini();dirty=true
}
function resize(){renderer.setSize(innerWidth,innerHeight);view()}
function center(a){focus.copy(point(...a.cell));view()}
function sync(){
 fog.update(dogs,boost);refreshMini();renderer.shadowMap.needsUpdate=true;adapter.sync();adapter.inspect(inspect)
 for(const a of map.actors){
  const u=units.get(a.id)
  u.root.visible=inspect||fog.visible(...a.cell);u.ring.visible=!inspect&&u.root.visible
  if(!moving.has(a.id))u.root.position.copy(point(...a.cell))
  u.ring.position.copy(u.root.position);u.ring.position.y=.088
  u.ring.scale.setScalar(a===dogs[sel]?1.22:.88)
  u.root.rotation.y=T.MathUtils.degToRad(a.yawDeg)
 }
 buttons.forEach((el,i)=>el.classList.toggle('active',sel===i))
 const normal=new T.Color(1,1,1),dim=new T.Color(.125,.201,.29)
 for(const [mesh,items,crown] of batches){
  let count=0
  for(const [mat,it] of items){
   const [x,z,w,d]=it.rect??[Math.floor(it.position[0]),Math.floor(it.position[2]),1,1]
   let light=inspect?2:0
   for(let j=z;j<z+d&&light<2;j++)for(let i=x;i<x+w&&light<2;i++)light=Math.max(light,fog.read(i,j))
   if(!light)continue
   if(crown&&!inspect&&dogs.some(a=>Math.hypot(a.cell[0]-x+1.8,a.cell[1]-z+3.1)<3.1))continue
   mesh.setMatrixAt(count,mat);mesh.setColorAt(count,light===2?normal:dim);count++
  }
  mesh.count=count;mesh.visible=count>0;mesh.instanceMatrix.needsUpdate=true
  if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true
 }
 $('here').hidden=!inspect
 $('fog').setAttribute('aria-pressed',String(!inspect));$('fog').textContent=inspect?'Включить туман':'Туман включён'
 $('pulse').setAttribute('aria-pressed',String(!!boost))
 drawMini();dirty=true
}
function select(i){if(busy)return;$('go').value='-1';sel=i;inspect=false;height=22;heading=158;sync();center(dogs[i]);say(rules.dogs[dogs[i].id].label+' · Выбери свободную клетку. За раз можно пройти до 18 шагов.')}
function step(){
 if(busy)return
 for(const a of map.actors){
  const pts=map.patrols[a.id];if(!pts)continue
  for(let i=0;i<3;i++){
   let goal=pts[a.next??1], dx=Math.sign(goal[0]-a.cell[0]),dz=Math.sign(goal[1]-a.cell[1])
   const dest=[a.cell[0]+dx,a.cell[1]+dz]
   if(map.actors.some(v=>v.cell[0]===dest[0]&&v.cell[1]===dest[1]))break
   a.cell=dest;a.yawDeg=Math.atan2(dx,dz)*180/Math.PI
   if(dest[0]===goal[0]&&dest[1]===goal[1])a.next=((a.next??1)+1)%pts.length
  }
 }
 tick++;boost=0;sync();say('Патрули переместились · Шаг '+tick+' · В режиме разведки собак не ловят.')
}
function walk(x,z){
 if(busy||x<0||x>=W||z<0||z>=H)return
 const who=dogs.findIndex(a=>a.cell[0]===x&&a.cell[1]===z)
 if(who!==-1){select(who);return}
 const a=dogs[sel],u=units.get(a.id),from=a.cell[1]*W+a.cell[0],goal=z*W+x
 const prev=new Map([[from,-1]]),q=[from]
 const occ=new Set(map.actors.filter(v=>inspect||fog.visible(...v.cell)).map(v=>v.cell[0]+W*v.cell[1]))
 for(let i=0;i<q.length&&!prev.has(goal);i++){
  let k=q[i],j=Math.floor(k/W),l=k%W
  const neighbors=[[l+1,j],[l,j+1],[l-1,j],[l,j-1]]
  if(jumps.has(k)&&(inspect||fog.read(l,j)))neighbors.unshift(jumps.get(k))
  for(const [xx,zz] of neighbors){
   const id=zz*W+xx
   if(xx<0||xx>=W||zz<0||zz>=H||prev.has(id)||occ.has(id))continue
   if((inspect||fog.read(xx,zz))&&map.grid[zz][xx])continue
   prev.set(id,k);q.push(id)
  }
 }
 if(!prev.has(goal)){say('Сюда не пройти. Попробуй соседнюю клетку.');return}
 const path=[]
 for(let k=goal;k!==from;k=prev.get(k))path.unshift([k%W,Math.floor(k/W)])
 const token=cancel
 busy=true;moving.add(a.id);cursor.visible=false
 u.idle.stop();u.walk.play()
 function stop(msg){busy=false;moving.delete(a.id);u.walk.stop();u.idle.play();sync();say(msg)}
 function advance(i){
  if(i===path.length||i===18){stop(i===path.length?'На месте. Выбери следующий участок пути.':'Пройдено 18 клеток. Выбери точку дальше.');return}
  const [nx,nz]=path[i]
  if(map.grid[nz][nx]||map.actors.some(v=>v.cell[0]===nx&&v.cell[1]===nz)){stop('Путь перекрыт. Выбери обход.');return}
  if(Math.abs(a.cell[0]-nx)+Math.abs(a.cell[1]-nz)>1){
    a.cell=[nx,nz];u.root.position.copy(point(nx,nz));sync();center(a);say('Собака прошла под проспектом.')
    setTimeout(()=>{if(cancel===token)advance(i+1)},210);return
  }
  const start=performance.now(),old=point(...a.cell),end=point(nx,nz)
  a.yawDeg=Math.atan2(nx-a.cell[0],nz-a.cell[1])*180/Math.PI;u.root.rotation.y=a.yawDeg*Math.PI/180
  function frame(t){
   if(cancel!==token)return
   let f=clamp((t-start)/145,0,1)
   u.root.position.lerpVectors(old,end,f);u.ring.position.copy(u.root.position);dirty=true
   if(f<1){requestAnimationFrame(frame);return}
   a.cell=[nx,nz];sync()
   const projected=end.clone().project(camera)
   if(Math.abs(projected.x)>.75||Math.abs(projected.y)>.65)center(a)
   advance(i+1)
  }
  requestAnimationFrame(frame)
 }
 advance(0)
}
function pick(e){
 ray.setFromCamera({x:e.clientX/innerWidth*2-1,y:1-e.clientY/innerHeight*2},camera)
 return ray.ray.intersectPlane(floor,new T.Vector3())
}
function zoom(b){height=clamp(height*b,9,Math.max(455,810*innerHeight/innerWidth));view()}
async function main(){
 await Promise.all(Object.entries(bytes).map(async ([k,v])=>{
  const b=Uint8Array.from(atob(v),c=>c.charCodeAt(0));assets[k]=await loader.parseAsync(b.buffer,'')
 }))
 const grouped=new Map()
 for(const it of map.instances){
  const root=assets[it.model].scene;root.updateMatrixWorld()
  const transform=new T.Matrix4().makeRotationY(it.yawDeg*Math.PI/180).scale(new T.Vector3().setScalar(it.scale??1)).setPosition(...it.position)
  root.traverse(o=>{
   if(!o.isMesh)return
   const mat=transform.clone().multiply(o.matrixWorld)
   const key=o.uuid+'-'+Math.floor(it.position[0]/32)+'-'+Math.floor(it.position[2]/32)
   if(!grouped.has(key))grouped.set(key,[o,[],it.terrain||it.urban])
   grouped.get(key)[1].push([mat,it])
  })
 }
 for(const [o,items,ground] of grouped.values()){
  const m=new T.InstancedMesh(o.geometry,ground?adapter.material(o.material):o.material,items.length)
  items.forEach(([mat],i)=>m.setMatrixAt(i,mat));m.computeBoundingSphere();m.castShadow=!items[0][1].terrain;m.receiveShadow=true;scene.add(m)
  if(!ground)batches.push([m,items,o.name==='Crown'])
 }
 for(const a of map.actors){
  const asset=assets[a.model],root=asset.scene.clone(),mixer=new T.AnimationMixer(root)
  const shade=new T.Mesh(shadowGeometry,shadowMaterial);shade.rotation.x=-Math.PI/2;shade.scale.x=.59;shade.position.y=.032;root.add(shade)
  const ring=disk(rules.dogs[a.id]?.color|| (map.patrols[a.id]?'#ff572f':'#fbefd4'))
  const act=name=>mixer.clipAction(asset.animations.find(c=>c.name===name))
  const idle=act('Idle').play(),walk=act('Walk')
  units.set(a.id,{root,mixer,ring,idle,walk});scene.add(root)
 }
 for(const e of map.exits)for(const [x,z] of e.cells){const m=disk(e.id==='lane'?'#db95f5':'#65ffb0',.43);m.position.set(x+.5,.024,z+.5)}
 for(const [i,a] of dogs.entries()){
  const el=document.createElement('button'), dog=rules.dogs[a.id]
  el.className='dog';el.style.setProperty('--c',dog.color)
  el.innerHTML='<img alt="" src="data:image/png;base64,'+icons[a.id]+'">'+dog.label
  el.onclick=()=>select(i);buttons.push(el);$('row').insertBefore(el,$('pulse'))
 }
 $('here').onclick=()=>{
  if(busy)return
  let best=1e7,cell=null
  const allowed=(x,z)=>x>=0&&x<W&&z>=0&&z<H&&!map.grid[z][x]&&!map.actors.slice(3).some(a=>a.cell[0]===x&&a.cell[1]===z)
  for(let i=-24;i<=24;i++)for(let j=-24;j<=24;j++){
   const x=Math.floor(focus.x)+i,z=Math.floor(focus.z)+j
   if(!allowed(x,z)||!allowed(x-1,z)||!allowed(x+1,z))continue
   const cost=i*i+j*j+([2,3].includes(types[z*W+x])?68:0)
   if(cost<best){cell=[x,z];best=cost}
  }
  if(!cell){say('Здесь тесно. Сдвинь камеру к открытой улице.');return}
  dogs.forEach((a,i)=>a.cell=[cell[0]+i-1,cell[1]])
  sel=0;boost=0;inspect=false;height=24;sync();center(dogs[1])
  $('go').value='-1';say('Стая здесь. Выбери клетку для разведки.')
 }
 map.landmarks.forEach((l,i)=>$('go').add(new Option(l.label,i)))
 $('go').add(new Option('Весь проспект','all'))
 $('go').onchange=()=>{
  if($('go').value==='all'){
   inspect=true;heading=0;height=Math.max(350,800*innerHeight/innerWidth);focus.set(W/2,0,H/2);sync();view();say('От метро до площади Свободы • Выбери ориентир или приблизь карту.');return
  }
  let l=map.landmarks[Number($('go').value)];if(!l)return
  focus.copy(point(...l.cell));heading=l.id==='liberty'?-104:l.az; height=l.span/Math.min(1.46,innerWidth/innerHeight);inspect=true;sync();view();say('Обзор · '+l.label+'. Перетаскивай карту или выбери собаку для разведки.')}
 $('fog').onclick=()=>{inspect=!inspect;sync();if(!inspect){height=22;heading=158;$('go').value='-1';center(dogs[sel])}say(inspect?'Обзор всей карты. Память стаи не меняется.':'Видимость стаи восстановлена.')}
 $('turn').onclick=step;$('pulse').onclick=()=>{if(busy)return;$('go').value='-1';heading=158;height=22;boost=boost?0:rules.fog.boost;inspect=false;sel=0;center(dogs[0]);sync();say(boost?'Бублик видит ещё на 5 клеток до шага патрулей.':'Обычный радиус обзора.')}
 $('reset').onclick=()=>{
  cancel++;moving.clear();busy=false;sel=0;tick=0;boost=0;inspect=false;height=22;heading=158;$('go').value=-1
  JSON.parse(initial).forEach((a,i)=>{const item=map.actors[i];Object.assign(item,a);delete item.next;const u=units.get(item.id);u.walk.stop();u.idle.play()})
  fog.reset();sync();center(dogs[0]);say('Карта сброшена. Выбери клетку для разведки.')
 }
 $('plus').onclick=()=>zoom(.76);$('minus').onclick=()=>zoom(1.33);$('home').onclick=()=>select(sel)
 $('left').onclick=()=>{heading-=30;view()}
 $('right').onclick=()=>{heading+=30;view()}
 $('go').value='0';$('go').onchange()
 
 mini.onpointerdown=e=>{const r=mini.getBoundingClientRect();focus.set((e.clientX-r.left)*W/r.width,0,(e.clientY-r.top)*H/r.height);$('go').value='-1';view()}
 let drag
 screen.onpointerdown=e=>{if(e.button!==0)return;screen.setPointerCapture(e.pointerId);drag={p:pick(e),x:e.clientX,y:e.clientY,m:false}}
 screen.onpointermove=e=>{
  const q=pick(e)
  if(drag){
   if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>4)drag.m=true
   if(drag.m){$('go').value='-1';focus.add(drag.p.clone().sub(q));view();cursor.visible=false}
   return
  }
  const x=Math.floor(q.x),z=Math.floor(q.z);cursor.visible=!inspect&&!busy&&x>=0&&x<W&&z>=0&&z<H
  cursor.position.set(x+.5,.06,z+.5);dirty=true
 }
 screen.onpointercancel=()=>drag=null
 screen.onpointerup=e=>{if(drag&&!drag.m&&!inspect){const q=pick(e);walk(Math.floor(q.x),Math.floor(q.z))}drag=null}
 screen.onwheel=e=>{e.preventDefault();zoom(Math.exp(clamp(e.deltaY,-200,200)*.0017))}
 window.addEventListener('keydown',e=>{if(e.target.tagName==='SELECT')return;if(/^[123]$/.test(e.key))select(+e.key-1);if(e.key.toLowerCase()==='f')$('fog').click()})
 window.addEventListener('resize',resize);resize();sync()
 let last=0
 function frame(t){
  if(dirty||(!inspect&&t-last>150)){
   const dt=Math.min(.18,(t-last)/1000);last=t
   for(const u of units.values())if(u.root.visible)u.mixer.update(dt)
   renderer.render(scene,camera);dirty=false
  }
  requestAnimationFrame(frame)
 }
 frame(0);$('loader').remove()
}
main().catch(e=>{$('loader').textContent=e.message;console.error(e)})
