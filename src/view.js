import * as T from 'three'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {makeWorld} from './world.js'
import {makeCar} from './car.js'
import {direct} from './director.js'
import {spec,FINISH} from './physics.js'
import {clamp} from './draw.js'

const Z=[2.05,-2.05]
const pose=(c,x=0)=>({x,y:0,pitch:0,v:0,spin:[0,0],wheels:spec(c).radii,air:false})
function studio(r){
  r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.15
  const room=new RoomEnvironment(),env=new T.PMREMGenerator(r)
  const map=env.fromScene(room,.04)
  room.dispose();env.dispose()
  return map.texture
}

let aux,ambient
export function preview(host,data,i){
  if(!aux){
    aux=new T.WebGLRenderer({antialias:true,alpha:true})
    aux.setSize(1060,510,false);ambient=studio(aux)
  }
  const el=aux.domElement;el.id='model'
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(29,1060/510,.08,34)
  const car=makeCar(data,i),stand=pose(data)
  scene.environment=ambient;scene.environmentIntensity=.78
  scene.add(car.root,new T.HemisphereLight(0xfffaf2,0xa687cd,1.8))
  for(const [x,z,c] of [[4,4,0xffdbac],[-5,-4,0x88bbff]]){
    const l=new T.DirectionalLight(c,2.4);l.position.set(x,5,z);scene.add(l)
  }
  const h=spec(data).height
  // Begin on the unmodified sheet. Dolly into the relief as the first
  // three-quarter angle reveals the depth, then allow free rotation.
  const source=data.sheet||data.image
  const page=new T.CanvasTexture(source)
  page.colorSpace=T.SRGBColorSpace
  const paper=new T.Mesh(new T.PlaneGeometry(4.5,4.5*source.height/source.width),
    new T.MeshBasicMaterial({map:page,transparent:true,toneMapped:false,depthWrite:false}))
  paper.position.set(0,h*.48,1.26)
  scene.add(paper)
  let ang=0,tilt=0,last=performance.now(),drag
  const started=last
  let manual=false
  const frame=now=>{
    if(!host.isConnected||el.parentNode!==host){
      car.dispose();paper.geometry.dispose();paper.material.dispose();page.dispose()
      return
    }
    const progress=manual?1:T.MathUtils.smootherstep(now-started,115,1370)
    if(!manual&&now-started<1430){ang=.61*progress;tilt=.21*progress}
    paper.material.opacity=1-T.MathUtils.smoothstep(progress,.05,.79)
    paper.visible=paper.material.opacity>.001
    car.root.visible=progress>.025
    car.root.scale.z=.09+.91*progress
    if(!drag&&now-last>1200)ang+=.006
    const dist=Math.max(6.6,h*2.88,1.35+9.4*source.height/source.width)
    camera.position.set(Math.sin(ang)*dist,h*.46+tilt*dist,Math.cos(ang)*dist)
    camera.lookAt(0,h*.46,0);car.update(stand,now*.001,0)
    aux.render(scene,camera);requestAnimationFrame(frame)
  }
  el.onpointerdown=e=>{manual=true;drag=[e.clientX,e.clientY,ang,tilt];el.setPointerCapture(e.pointerId)}
  el.onpointermove=e=>{if(drag){ang=drag[2]-(e.clientX-drag[0])*6/el.clientWidth;tilt=clamp(drag[3]+(e.clientY-drag[1])*.006,.02,1.1)}}
  el.onpointerup=el.onpointercancel=()=>{drag=null;last=performance.now()}
  host.appendChild(el);frame(last)
}

export function createView(canvas,cars){
  const renderer=new T.WebGLRenderer({canvas,antialias:Math.min(innerWidth,innerHeight)>650,alpha:false,powerPreference:'high-performance'})
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(37,1,.08,760)
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap
  scene.environment=studio(renderer);scene.environmentIntensity=.74
  const world=makeWorld(scene,renderer)
  let budget=1
  let garagePose,models=[],colors=[],orbit=0,tilt=0,grab,focus=0,pixel=1
  function resize(){
    camera.aspect=innerWidth/innerHeight
    const mobile=Math.min(innerWidth,innerHeight)<680
    const cap=mobile?720000:1940000
    pixel=Math.min(devicePixelRatio||1,mobile?1.45:1.55,Math.sqrt(cap/(innerWidth*innerHeight)))*budget
    renderer.setPixelRatio(pixel);renderer.setSize(innerWidth,innerHeight,false)
    camera.updateProjectionMatrix()
  }
  resize();addEventListener('resize',resize)
  function change(i){
    const car=makeCar(cars[i],i)
    models[i]?.dispose();models[i]=car;scene.add(car.root)
    world.change(i,cars[i])
    colors[i]=cars[i].color
    garagePose=cars.map((c,k)=>pose(c,k?1.18:-1.18))
  }
  change(0);change(1)
  canvas.onpointerdown=e=>{
    if(document.body.classList.contains('racing'))return
    grab=[e.clientX,e.clientY,orbit,tilt];canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove=e=>{if(grab){orbit=grab[2]-(e.clientX-grab[0])*.009;tilt=clamp(grab[3]+(e.clientY-grab[1])*.012,-.5,4.7)}}
  canvas.onpointerup=canvas.onpointercancel=()=>{grab=null}
  canvas.ondblclick=()=>{orbit=0;tilt=0}
  const look=(x,y,z,tx,ty,tz,fov,shift=0)=>{
    camera.position.set(x,y,z)
    camera.fov=fov;camera.lookAt(tx,ty,tz);camera.updateProjectionMatrix()
    camera.projectionMatrix.elements[9]=shift
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    focus=tx
  }
  const paint=(t,st,race)=>{
    for(let i=0;i<2;i++)models[i].update(st[i],t,Z[i])
    world.update(t,camera,focus,st,colors,race);renderer.render(scene,camera)
  }
  function showGarage(t){
    const a=camera.aspect,phone=a<.91,small=innerWidth<=800||a<1
    const angle=(phone?1.17:.831)+.045*Math.sin(t*.23)+orbit
    const d=(phone?11.8:10.35)+.25*Math.sin(t*.3)+Math.max(0,1.38-a)*3.2
    const fov=T.MathUtils.radToDeg(2*Math.atan(Math.max(.309,5.86/d/a)))
    if(phone){garagePose[0].x=-.27;garagePose[1].x=.27}else{garagePose[0].x=-1.18;garagePose[1].x=1.18}
    look(Math.sin(angle)*d,(phone?3.9:1.75)+tilt+.09*Math.sin(t*.38),Math.cos(angle)*d,0,.98,0,fov,phone?-.22:small?-.16:-.097)
    paint(t,garagePose)
  }
  function displayRace(t,st,mode,race,slow=-1){
    direct(look,camera.aspect,t,st,mode,race,slow)
    paint(t,st,race)
  }
  function finishShot(index,t){
    const a=camera.aspect,phone=a<.95
    const st=garagePose.map((s,i)=>({...s,x:FINISH+30+(i===index?.9:-2.3)}))
    const z=Z[index],target=st[index]
    if(phone){
      look(target.x+6.6,3.8,z+Math.sign(z)*9,target.x,.95,z,T.MathUtils.radToDeg(2*Math.atan(.307/a)),-.36)
      paint(t,st);return
    }
    const angle=.8+.23*Math.sin(t*.38),d=phone?10.3:7.3
    look(target.x+d*Math.sin(angle),1.52,z+Math.sign(z)*d*Math.cos(angle),target.x,.95,z,Math.min(70,Math.max(31,35/a)),phone?-.09:-.04)
    paint(t,st)
  }
  function shrink(){
    if(budget<.59)return
    budget*=.82
    if(budget<.75)renderer.shadowMap.enabled=false
    resize()
  }
  return {change,showGarage,displayRace,finishShot,shrink,reset(){orbit=tilt=0;grab=null},renderer}
}
