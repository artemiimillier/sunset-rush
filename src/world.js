import * as T from 'three'
import {road,FINISH,track} from './physics.js'

import {V,C,TAU,rng,texture,geometry,add} from './scene-kit.js'
import {horizon,beach,promenade,signs} from './skyline.js'

import {reflection,reflectionGLSL} from './reflection.js'
import {tide} from './tide.js'
import {makeStages} from './stages.js'

const {water,mud,bridge,train}=track
const voidAt=x=>x>bridge.start&&x<bridge.end||x>train.start&&x<train.end
// World-space wet pavement. The two colour streaks follow the actual physical states.
function highway(scene,vars,rand){
 const asphalt=texture(1024,1024,(g,w,h)=>{
   const a=g.createImageData(w,h)
   for(let j=0;j<h;j++){
     let z=j/h*10.4-5.2
     let t=Math.abs(Math.abs(z)-2.05)
     let shadow=Math.exp(-((t-.8)**2)/.07)
     let grain=rand()*4
     for(let i=0;i<w;i++){
       let v=56+rand()*22+grain-10*shadow+Math.sin(j*.19)*1.5
       let b=4*(i+j*w)
       a.data[b]=v*.77;a.data[b+1]=v*.8;a.data[b+2]=v;a.data[b+3]=255
     }
   }
   g.putImageData(a,0,0)
   for(let k=0;k<20000;k++){
     g.fillStyle=k%2?'#ffffff18':'#01092038'
     g.fillRect(rand()*w,rand()*h,rand()*3+1,rand()*2+1)
   }
   for(let k=0;k<16;k++){
     g.fillStyle='#211b36';g.fillRect(w*k/16,20,2,h-40)
   }
   for(const y of [65,h-65]){
     g.fillStyle='#ffde90';g.fillRect(0,y-6,w,12)
     g.fillStyle='#ffeee0';g.fillRect(0,y-1,w,3)
   }
   for(let k=0;k<2;k++){
     g.fillStyle='#ffeaca';g.fillRect(w*k/2,h/2-9,w*.235,18)
     g.fillStyle='#ffe4b2';g.fillRect(w*k/2+w*.28,h/2-4,9,8)
   }
   for(let k=0;k<22000;k++){
     g.fillStyle='#1f213633'
     g.fillRect(rand()*w,rand()*h,rand()*4,rand()*3)
   }
 })
 const mat=new T.MeshLambertMaterial({map:asphalt})
 mat.onBeforeCompile=shader=>{
   Object.assign(shader.uniforms,vars)
   shader.vertexShader='varying vec3 vStreet;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvStreet=position;')
   shader.fragmentShader=`
   ${reflectionGLSL}
   varying vec3 vStreet;
   uniform sampler2D grains,breakers;
   uniform vec3 sun,ride[2],paint[2];
   uniform vec2 bed;
   `+shader.fragmentShader.replace('#include <opaque_fragment>',`
    vec3 dir=normalize(vStreet-cameraPosition);
    float dist=length(vStreet-cameraPosition);
    vec2 h=vStreet.xz;
    float spec=pow(max(0.,dot(reflect(dir,vec3(0.,1.,0.)),sun)),54.);
    float n=texture2D(grains,h*vec2(.13,.41)).r;
    float wet=texture2D(grains,h*vec2(.0024,.006)).r*.6+.22+n*.26;
    float glint=.4+.6*n;
    float fresnel=pow(1.-abs(dir.y),3.);
    vec3 refl=vec3(.046,.029,.14)*fresnel;
    refl+=spec*vec3(.27,.68,1.49)*glint;
    float kerb=smoothstep(2.55,5.2,abs(h.y));
    float spacing=abs(mod(h.x+9.,18.)-9.);
    refl+=mix(vec3(.71,.015,1.15),vec3(.013,.51,1.24),step(0.,h.y))*kerb*(.17+.32*exp(-spacing*.7));
    for(int k=0;k<2;k++){
      vec2 ray=h+dir.xz*clamp((ride[k].y+.52-vStreet.y)/max(.2,-dir.y),0.,3.8);
      vec2 d=(ray-ride[k].xz)*vec2(.43,.92);
      float body=exp(-dot(d,d)*1.56)*smoothstep(0.,.31,-dir.y);
      refl=mix(refl,paint[k]*.29,body);
      vec2 beam=h-ride[k].xz;
      refl+=vec3(.18,.57,.97)*smoothstep(1.8,2.7,beam.x)*exp(-max(beam.x,0.)*.21-1.6*pow(abs(abs(beam.y)-.56),2.))*step(beam.x,14.);
      vec2 tail=abs(ray-ride[k].xz)-vec2(2.,.61);
      refl+=vec3(.77,.075,.05)*exp(-dot(tail,tail)*6.)*.56;
    }
    float puddle=smoothstep(.45,.84,wet);
    vec2 wobble=vec2(n-.5,texture2D(grains,h*.049).r-.5)*vec2(.007,.037)*(1.13-.66*puddle);
    vec4 reflected=mirrorAt(vStreet,wobble);
    float coat=(1.-smoothstep(.055,.7,abs(vStreet.y-mirror.x)))*reflected.a;
    vec3 surface=outgoingLight;
    float pool=(.105+.32*fresnel+.26*puddle)*coat;
    outgoingLight=mix(surface,reflected.rgb,pool);
    refl*=1.-.56*coat;
    float reflection=mix(.28,1.,smoothstep(.013,.052,surface.r));
    outgoingLight+=refl*wet*glint*(1.-smoothstep(28.,100.,dist)*.75)*reflection;
    if(h.x>bed.x&&h.x<bed.y){
      float a=texture2D(breakers,h*vec2(.18,.36)).b;
      float ruts=abs(abs(abs(h.y)-2.05)-.85);
      float detail=texture2D(breakers,h*vec2(.59,.53)).b;
      vec3 silt=mix(vec3(.032,.009,.006),vec3(.318,.113,.028),a*detail*1.48);
      outgoingLight=mix(silt,reflected.rgb,.13*puddle*coat)+.017*n-.009;
      outgoingLight*=.45+.55*smoothstep(.05,.4,ruts+.12*detail);
      outgoingLight+=vec3(.32,.23,.09)*smoothstep(.72,.93,a)*glint;
    }
    #include <opaque_fragment>
   `)
 }
 // The upper and lower roads must be independent meshes where they overlap.
 const runs=[[-100,bridge.start],[bridge.end,train.start],[train.end,train.exit],[train.merge,FINISH+195]]
 // Long flat stretches need few vertices. Keep the fine spacing on the
 // corrugated channel floor, ramps and mud where contact height matters.
 const samples=([a,b,layer])=>{
   const n=Math.ceil((b-a)*3),rows=[]
   for(let i=0;i<=n;i++){
     const x=a+(b-a)*i/n,y=road(x,layer)
     if(i>0&&i<n&&y===0&&rows.at(-1).y===0&&x-rows.at(-1).x<7&&road(x+.34,layer)===0)continue
     rows.push({x,y})
   }
   return rows
 }
 const rows=runs.map(samples)
 // At the merge the returning lower lane needs its own open slot. The
 // descending half-deck above it would otherwise pass through the cabin.
 const fork=['road','lower'].map(layer=>{
   const halves=[new T.Group(),new T.Group()]
   scene.add(...halves)
   return {route:[samples([train.exit,train.merge,layer])],halves}
 })
 function strip(z0,z1,h0,h1,material,parent=scene,paths=rows,v0=0,v1=1){
   const p=[],uv=[],idx=[]
   for(const run of paths){
     run.forEach(({x,y},i)=>{
       const j=p.length/3
       p.push(x,y+h0,z0,x,y+h1,z1);uv.push(x/16,v0,x/16,v1)
       if(i)idx.push(j-2,j-1,j,j,j-1,j+1)
     })
   }
   const obj=add(parent,geometry(p,idx,uv),material);obj.receiveShadow=true
   if(parent!==scene)return
   for(const {route,halves} of fork){
     if(z0<0&&z1>0){
       strip(z0,0,h0,h1,material,halves[1],route,0,.5)
       strip(0,z1,h0,h1,material,halves[0],route,.5,1)
     }else strip(z0,z1,h0,h1,material,halves[z0>0?0:1],route)
   }
 }
 strip(-5.2,5.2,0,0,mat)
 const wall=new T.MeshBasicMaterial({side:T.DoubleSide,toneMapped:false,
   map:texture(1024,352,(g,w,h)=>{
     g.fillStyle='#111126';g.fillRect(0,0,w,h)
     for(let j=0;j<w;j+=128){
       g.fillStyle='#211c39';g.fillRect(j+5,0,122,h)
       g.fillStyle='#39254c';g.fillRect(j+9,0,4,h)
       for(let y=21;y<h;y+=46){
         g.fillStyle='#7f6f89';g.fillRect(j+4,y,4,4)
       }
     }
     const grad=g.createLinearGradient(0,0,w,0)
     grad.addColorStop(0,'#ff496d');grad.addColorStop(.5,'#ffbf6a');grad.addColorStop(1,'#ff496d')
     g.fillStyle=grad;g.fillRect(0,h-11,w,5)
     for(let j=0;j<w;j+=64){
       g.beginPath();g.moveTo(j+3,h-28);g.lineTo(j+27,h-28);g.lineTo(j+53,h-58)
       g.lineTo(j+27,h-88);g.lineTo(j+3,h-88);g.lineTo(j+29,h-58);g.closePath();g.fill()
     }
     g.fillRect(0,h-106,w,4)
   })})
 const divider=new T.MeshLambertMaterial({map:texture(512,32,(g,w,h)=>{
    for(let i=0;i<8;i++){g.fillStyle=i%2?'#ff3655':'#fffad1';g.fillRect(i*64,0,64,h)}
 })})
 for(const s of [-1,1]){
   const band=(l,r,a,b,m)=>s===1?strip(l,r,a,b,m):strip(-r,-l,b,a,m)
   band(4.96,5.48,.013,.087,divider)
   band(5.48,5.55,.087,-.26,wall)
   band(5.5,5.5,-.26,-.56,wall)
   band(5.48,5.54,.092,.092,new T.MeshBasicMaterial({color:s===1?0x37edff:0xff338c}))
 }
 // The exposed inside of each raised ramp is a retaining wall. A
 // back-facing open road surface would leave the upper vehicle floating.
 for(let lane=0;lane<2;lane++){
   const sign=lane?-1:1,outer=5.46*sign
   const side=fork[0].halves[lane],route=fork[0].route
   const p=[],uv=[],idx=[]
   route[0].forEach(({x,y},i)=>{
     const j=2*i
     p.push(x,y-.009,sign*.002,x,-.36,sign*.002)
     uv.push(x/14,1,x/14,0)
     if(i)idx.push(j-2,j-1,j,j,j-1,j+1)
   })
   add(side,geometry(p,idx,uv),wall)
   strip(0,outer,-.28,-.28,wall,side,route)
   strip(0,sign*.12,.008,.008,new T.MeshBasicMaterial({side:T.DoubleSide,color:lane?0x65fcff:0xff7bcd}),side,route)
 }
 return (x,race,st)=>{
   const nearby=x>train.exit-275&&x<train.merge+255
   for(let lane=0;lane<2;lane++){
     const lower=nearby&&(st[lane].support==='lower'||race?.events?.some(e=>e.lane===lane&&e.type==='train'))
     fork[0].halves[lane].visible=nearby&&!lower
     fork[1].halves[lane].visible=nearby&&lower
   }
 }
}

// Instanced clusters bound CPU cost to the number of materials, not palms, lamps or windows.
function builder(scene,regional=false){
  const cube=new T.BoxGeometry(),tube=new T.CylinderGeometry(.5,.5,1,10)
 const lit=new T.MeshLambertMaterial(),flat=new T.MeshBasicMaterial({toneMapped:false})
  const temp=new T.Object3D(),bins=new Map(),moving=[]
  function item(g,m,c,x,y,z,w,h,d,az=0,ay=0,cast=false,span=0,rotation=null){
    if(regional&&!span&&w<150&&(g===cube||g===tube))span=178
    const key=g.id+':'+m.id+':'+cast+':'+(span?Math.floor(x/span):'')
    if(!bins.has(key))bins.set(key,{g,m,cast,data:[],span})
    const b=bins.get(key)
    temp.position.set(x,y,z);temp.scale.set(w,h,d)
    if(rotation)temp.quaternion.copy(rotation)
    else temp.rotation.set(0,ay,az,'YXZ')
    temp.updateMatrix()
    b.data.push([temp.matrix.clone(),C(c)])
  }
  const box=(c,x,y,z,w,h,d,glow=false,az=0,ay=0,cast=false)=>item(cube,glow?flat:lit,c,x,y,z,w,h,d,az,ay,cast)
  const rod=(c,a,b,w,glow=false,cast=false)=>{
    const dir=b.clone().sub(a),p=a.clone().lerp(b,.5),len=dir.length()
    item(tube,glow?flat:lit,c,p.x,p.y,p.z,w,len,w,0,0,cast,0,new T.Quaternion().setFromUnitVectors(V(0,1,0),dir.normalize()))
  }
  function finish(){
    for(const {g,m,cast,data,span} of bins.values()){
      const batch=new T.InstancedMesh(g,m,data.length)
      data.forEach(([matrix,col],i)=>{batch.setMatrixAt(i,matrix);batch.setColorAt(i,col)})
      batch.castShadow=cast;batch.receiveShadow=cast
      if(span){batch.computeBoundingBox();moving.push(batch)}
      scene.add(batch)
    }
    bins.clear()
  }
  return {box,rod,item,finish,moving,cube}
}
function circuit(scene,b,panels){
 const {box,rod}=b
 const pink=0xdf4aff,blue=0x40faff,iron=0x29233e
 for(let x of [-8,FINISH]){
   const finish=x===FINISH
   const c=finish?blue:pink
   for(let s of [-1,1]){
     const z=s*5.96
     box(0x28223b,x,3.55,z,1.08,7.1,1.26,false,0,0,true)
     box(c,x,.41,z,1.41,.82,1.53,true)
     for(let q of [-1,1]){
       box(c,x+q*.56,3.76,z-s*.47,.075,6.45,.117,true)
       box(c,x+q*.56,3.76,z+s*.47,.075,6.45,.117,true)
       for(let j=0;j<7;j++){
         rod(0xe5b7cc,V(x+q*.567,j+.53,z-.38),V(x+q*.567,j+1.53,z+.38),.063)
       }
     }
     rod(iron,V(x,4.31,z),V(x,6.28,z-s*1.94),.19)
     rod(c,V(x,4.21,z),V(x,6.18,z-s*1.94),.085,true)
     for(let j=0;j<9;j++)box(j%2?c:0xffe6de,x,1.51+j*.29,z-s*.636,1.12,.074,.11,true)
   }
   box(iron,x,7.01,0,1.34,2,13.89,false,0,0,true)
   box(c,x,8.08,0,1.38,.16,14.01,true)
   box(c,x,5.93,0,1.38,.135,14.01,true)
   for(let s of [-1,1]){
     panels.sign(finish?1:0,x+s*.68,7,0,9.12,1.91,s*Math.PI/2)
     for(let j=0;j<4;j++)for(let k=0;k<4;k++)for(let lane of [-1,1]){
       box((j+k)%2?0x19152d:0xfff5dc,x+s*.68,6.31+j*.464,lane*(4.88+k*.48),.035,.467,.481,true)
     }
   }
 }
 for(const offset of [2.4,FINISH]){
   for(let j=0;j<3;j++)for(let k=0;k<26;k++){
      box((j+k)%2?0x181830:0xffebce,offset+(j-1)*.363,.009,(k-12.5)*.37,.364,.015,.371)
   }
 }
 for(const s of [-1,1]){
   const z=s*2.05
   for(let x of [-2.7,.0]){
     box(0xfff2d6,x,.013,z, .112,.017,3.19)
     for(let q of [-1,1])box(0xfff2d6,x+.34,.013,z+q*1.53,.72,.017,.127)
   }
   for(let x=-100;x<FINISH+190;x+=6){
     if(voidAt(x)||x>train.exit&&x<train.merge)continue
     const y=road(x),z=s*4.8,c=s===1?blue:pink
     box(iron,x,y+.05,z,.46,.085,.19)
     box(c,x,y+.091,z,.39,.066,.136,true)
   }
   for(let x=-24;x<FINISH+190;x+=43){
     if(voidAt(x))continue
     const z=7.21*s,col=(x%2===0)?blue:pink
     rod(iron,V(x,0,z),V(x,4.83,z),.075)
     box(iron,x,.18,z,.54,.36,.53)
     box(col,x,3.27,z-s*.42,.087,3.12,.84,true)
     for(let j=0;j<4;j++){
       box(0xfff8d3,x,3.77+j*.216,z-s*.42,.11,.08,.82,true)
     }
   }
 }
 for(let [start,end,tp] of [[water.start,water.end,9],[train.start-37,train.start,8]]){
   const col=tp===8?0xff7a37:blue
   for(let s of [-1,1]){
     box(iron,start-4,2.1,s*8.45,.25,1.5,4.62)
     box(iron,start-4,.7,s*8.45,.195,1.45,.25)
     for(const face of [-1,1])panels.sign(tp,start-4+.135*face,2.1,s*8.45,4.53,1.38,face*Math.PI/2)
     for(let j=start;j<=end;j+=2){
       const y=road(j)
       box(iron,j,y+.38,s*5.58,.18,.77,.24)
       box(col,j,y+.815,s*5.58,.2,.26,.26,true)
     }
     for(let j=0;j<4;j++){
       let x=start-14+j*2.83
       for(let q of [-1,1])box(col,x,road(x)+.014,s*2.11+q*.61,.37,.025,1.53,true,0,-q*.56)
     }
   }
 }
 // The seafront observation wheel is a fixed landmark as the camera travels past it.
 let center=V(68,24,-65)
 for(let i=0;i<36;i++){
   const a=TAU*i/36,b=TAU*(i+1)/36
   const pt=(a,r)=>V(center.x+Math.cos(a)*r,center.y+Math.sin(a)*r,center.z)
   rod(i%2?pink:0xffe5b3,pt(a,21),pt(b,21),.34,true)
   rod(blue,pt(a,19.7),pt(b,19.7),.12,true)
   rod(0x583853,pt(a,19.7),pt(b,21),.17)
   if(!(i%2)){
     rod(iron,center,pt(a,21),.14)
     const p=pt(a,21)
     box(iron,p.x,p.y-.8,p.z,1.85,1.63,2.2)
     box(i%4?pink:blue,p.x,p.y-.55,p.z,2.01,.67,2.18,true)
   }
 }
 for(let q of [-1,1])rod(iron,center,V(center.x+q*12,-1.7,-62),.82)
 box(0x775569,70,-.88,-65,56,1.6,12)
 box(0x775569,72,-.88,-37,7,1.58,58)
}
export function makeWorld(scene,renderer){
 const rand=rng(3112026)
 scene.background=C(0x0b0c2b)
 scene.fog=new T.FogExp2(0x26245c,.0058)
 const grains=texture(256,256,(g,w,h)=>{
   const a=g.createImageData(w,h)
   for(let i=0;i<a.data.length;i+=4){a.data[i]=rand()*255;a.data[i+3]=255}
   g.putImageData(a,0,0)
 },true)
 grains.magFilter=T.LinearFilter;grains.anisotropy=1
 const sun=V(-.84,.147,-.56).normalize()
 const vars={time:{value:0},grains:{value:grains},sun:{value:sun},
   ride:{value:[V(0,0,2.05),V(0,0,-2.05)]},paint:{value:[C(0xff2255),C(0x258aff)]}}
 vars.bed={value:new T.Vector2(mud.start,mud.end)}
 const reflect=reflection(scene,renderer,vars)
 const waterMeshes=tide(scene,vars,water)
 const sky=horizon(scene,vars)
 const carriageway=new T.Group()
 scene.add(carriageway)
 const roadLayers=highway(carriageway,vars,rand)
 const basin=add(scene,new T.PlaneGeometry(FINISH+500,700),
    new T.MeshLambertMaterial({color:0x171a33}),FINISH/2,train.pit-.16,0)
 basin.rotation.x=-Math.PI*.5
 const skipReflection=[carriageway,waterMeshes.sea,waterMeshes.ford,basin]
 const edgeStart=scene.children.length
 promenade(scene)
 const pavements=scene.children.slice(edgeStart)
 const sceneryStart=scene.children.length
 const batch=builder(scene,true),panels=signs(scene,rand)
 beach(rand,batch,panels)
 circuit(scene,batch,panels)
 panels.finish();batch.finish()
 // Keep the side-on race cameras clear of foreground posts and façades.
 // The road mesh, cars, terrain, and far side of the promenade stay intact.
 const roadside=new T.Plane(V(0,0,1),2000)
 const aboveGround=new T.Plane(V(0,-1,0),-.12)
 renderer.localClippingEnabled=true
 for(const object of scene.children.slice(sceneryStart)){
   const m=object.material
   if(m){
     m.clippingPlanes=[roadside,aboveGround]
     m.clipIntersection=true
   }
 }
 const stages=makeStages(scene,builder,vars)
 const fill=new T.HemisphereLight(0xc8d7ff,0x8051fe,1.13)
 const rim=new T.DirectionalLight(0x8dbbff,2.52)
 const key=new T.DirectionalLight(0xffdeff,1.36)
 key.position.set(6,7,4)
 rim.castShadow=true
 const shadowSize=innerWidth<760?768:1280
 rim.shadow.mapSize.set(shadowSize,shadowSize)
 Object.assign(rim.shadow.camera,{left:-22,right:22,top:21,bottom:-21,near:1,far:106})
 rim.shadow.camera.updateProjectionMatrix()
 rim.shadow.bias=-.00034;rim.shadow.normalBias=.026
 scene.add(fill,rim,rim.target,key)
 function update(t,camera,focusX,st,colors,race){
   const x=Number.isFinite(focusX)?focusX:0
   const z=camera.position.z
   roadside.normal.z=z>0?-1:1
   roadside.constant=Math.abs(z)>5.1&&(x>3||Math.abs(z)>9.25)?4.43:2000
   const submerged=x>water.start&&x<water.end&&camera.position.y<water.level+.05
   const trainSide=x>train.start-22&&x<train.merge&&Math.abs(z)>5.1
   aboveGround.constant=submerged||camera.position.y<0||trainSide?-14:-.12
   for(const land of pavements)land.visible=!trainSide||land.position.z*z<0
   scene.fog.color.set(submerged?0x096988:0x26245c)
   scene.fog.density=submerged?camera.aspect<.94?.031:.053:.0058
   fill.color.set(submerged?0x74f4ff:0xc8d7ff)
   key.color.set(submerged?0x5feaff:0xffdeff)
   waterMeshes.ford.visible=x>water.start-86&&x<water.end+86
   vars.time.value=t
   sky.position.copy(camera.position)
   for(let k=0;k<2;k++){
     if(st?.[k])vars.ride.value[k].set(st[k].x,st[k].y,k?-2.05:2.05)
     if(st?.[k])vars.motion.value[k].set(Math.abs(st[k].v),Math.min(1,(st[k].wet||0)*3))
     if(colors?.[k]!=null)vars.paint.value[k].set(colors[k])
   }
   const visibility=renderer.shadowMap.enabled?168:118
   for(const o of batch.moving){
     o.visible=o.boundingBox.min.x<x+visibility&&o.boundingBox.max.x>x-visibility
   }
   rim.target.position.set(x,road(x)+1,0)
   rim.position.set(x-39,24+road(x),-29)
   roadLayers(x,race,st)
   stages.update(t,x,st,race,submerged)
   const level=x>water.start-7&&x<water.end+7?water.level:st.some(s=>s.support==="lower"&&Math.abs(s.x-x)<7)?train.y:road(x)
   reflect(camera,level,skipReflection,sky,t)
 }
 return {update,change:stages.change}
}
