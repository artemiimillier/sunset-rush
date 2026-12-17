import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { spec, road, track } from './physics.js'

const {sin,cos,abs,min,max,sqrt,PI} = Math, TAU=2*PI
const clip=(v,l=0,h=1)=>max(l,min(h,v))
const mix=(a,b,u)=>a+(b-a)*u
function ease(a,b,x){const t=clip((x-a)/(b-a));return t*t*(3-2*t)}
function texture(w,h,draw){
  const c=document.createElement('canvas');c.width=w;c.height=h
  draw(c.getContext('2d'),w,h)
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
  return map
}
const solid=(color,metalness=.1,roughness=.38,options={})=>new T.MeshStandardMaterial({color,metalness,roughness,side:T.DoubleSide,...options})
const flat=(color,opts={})=>new T.MeshBasicMaterial({color,toneMapped:false,...opts})
function add(parent,obj,x=0,y=0,z=0){
  obj.position.set(x,y,z);parent.add(obj);return obj
}
const shape=(g,m,geo,...pos)=>add(g,new T.Mesh(geo,m),...pos)
const box=(g,m,x,y,z,w,h,d,r)=>shape(g,m,r?new RoundedBoxGeometry(w,h,d,1,r):new T.BoxGeometry(w,h,d),x,y,z)
function pipe(g,m,path,r,steps=6){
  const c=new T.CatmullRomCurve3(path.map(q=>new T.Vector3(...q)))
  return shape(g,m,new T.TubeGeometry(c,max(2,path.length-1),r,steps,false))
}
// Merge only within a rigid part. Tyres stay free to move on their own axles.
function batch(g){
  const buckets=new Map()
  for(const obj of g.children){
    obj.updateMatrix()
    const geo=obj.geometry.index?obj.geometry.toNonIndexed():obj.geometry
    geo.applyMatrix4(obj.matrix)
    if(!buckets.has(obj.material))buckets.set(obj.material,[])
    buckets.get(obj.material).push(geo)
  }
  g.clear()
  for(const [m,geos] of buckets){
    const mesh=shape(g,m,geos.length===1?geos[0]:mergeGeometries(geos))
    mesh.castShadow=mesh.receiveShadow=!m.isMeshBasicMaterial
  }
  return g
}
// A grid of longitudinal cross-sections, each with a matching row of picture UVs.
function sheet(g,m,sections,flip=false){
  if(sections.length<2)return
  const p=[],uv=[],faces=[],n=sections[0].length
  sections.forEach((row,i)=>row.forEach(([x,y,z,u=0,v=0],j)=>{
    p.push(x,y,z);uv.push(u,v)
    const a=i*n+j
    if(i&&j)faces.push(...(flip?[a-n-1,a,a-n,a-n-1,a-1,a]:[a-n-1,a-n,a,a-n-1,a,a-1]))
  }))
  const b=new T.BufferGeometry()
  b.setAttribute('position',new T.Float32BufferAttribute(p,3))
  b.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  b.setIndex(faces);b.computeVertexNormals()
  shape(g,m,b)
}
function radial(stops){
  return texture(128,128,g=>{
    const f=g.createRadialGradient(64,64,0,64,64,64)
    stops.forEach(([at,alpha])=>f.addColorStop(at,'rgba(255,255,255,'+alpha+')'))
    g.fillStyle=f;g.fillRect(0,0,128,128)
  })
}
function glazing(){
  return texture(768,320,(g,w,h)=>{
    const fill=g.createLinearGradient(0,0,0,h)
    ;[[0,'#151834'],[.42,'#35487f'],[.69,'#547ac6'],[.78,'#bd91ef'],[.82,'#99dafb'],[.83,'#242253'],[1,'#0a0a1c']].forEach(([p,c])=>fill.addColorStop(p,c))
    g.fillStyle=fill;g.fillRect(0,0,w,h)
    g.fillStyle='#211930a8'
    for(let i=0;i<80;i++){
      const y=245-30*(1+sin(i*61.4))*(.5+.45*sin(i*.27))
      g.fillRect(i*10,y,12,h-y)
    }
    for(const x of [115,172,615]){
      g.fillStyle='#fff5fa28';g.beginPath();g.moveTo(x,0);g.lineTo(x+185,h);g.lineTo(x+205,h);g.lineTo(x+35,0);g.fill()
    }
    g.strokeStyle='#141625';g.lineWidth=28;g.strokeRect(0,0,w,h)
  })
}
export function makeCar(car,index=0){
  const p=spec(car), {length:L,width:W,height:H,radii,axles}=p, C=p.clearance??.18
  const A=L*.5,B=W*.5,R=(radii[0]+radii[1])*.5
  const root=new T.Group(),shell=add(root,new T.Group()),tyres=[]
  const truck=car.demo===2, sport=car.demo===1
  const paint=solid(car.color,.36,.22),carbon=solid(0x121323,.29,.34),grille=solid(0x070817,.12,.58)
  const chrome=solid(0xdce9ff,.74,.21),rim=solid(truck?0xdbe7f8:0xffcb71,.63,.24)
  const rubber=solid(0x10111a,.03,.77),metal=solid(0x474866,.65,.31)
  const glass=solid(0xbfd9ff,.28,.13,{map:glazing()})
  const lamp=flat(0xfffcf4),accent=flat(0x9deaff),red=flat(0xff2140),ember=flat(0xff8a30)
  const source=car.bodyImage||car.image
  const ink=texture(source.width,source.height,(g,w,h)=>{
    g.fillStyle=car.color;g.fillRect(0,0,w,h)
    g.drawImage(source,0,0,w,h)
    // Keep the original lightning and star, filling in paper outside the demo outlines.
    if(car.demo){
      const im=g.getImageData(0,0,w,h),a=im.data
      for(let j=0;j<a.length;j+=4){
        if(a[j]>220&&a[j+1]>212&&a[j+2]>208){
          a[j]=truck?18:246;a[j+1]=truck?99:36;a[j+2]=truck?242:27
        }
      }
      g.putImageData(im,0,0)
    }
  })
  // Split the diffuse crayon layer and the specular clear coat. The crayon
  // stays legible when the face turns away from the lamps.
  const decal=solid(0xffffff,.07,.35,{map:ink,emissive:0xffffff,emissiveMap:ink,emissiveIntensity:.21})
  const contours=radii.map((r,i)=>p.contours?.[i]??car.wheels[i].contour?.map(q=>({x:r*q.x,y:r*q.y})))
  const swing=contours.map((points,i)=>points?.length?max(...points.map(v=>Math.hypot(v.x,v.y))):radii[i])
  const windows=glass.map
  windows.wrapS=T.MirroredRepeatWrapping
  const flareMap=radial([[0,1],[.08,.87],[.22,.33],[.5,.1],[1,0]])
  function glow(x,y,z,color,w,h,opacity=.7){
    const m=new T.SpriteMaterial({map:flareMap,color,transparent:true,opacity,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false})
    const sprite=add(root,new T.Sprite(m),x,y,z);sprite.scale.set(w,h,1)
  }

  // The drawing sets the roof line, sill, wheel positions and scale. The invisible
  // cross-sections add a cambered roof, side shoulders and curved bumpers.
  const profile=car.profile,lo=profile[0].x,span=profile.at(-1).x-lo
  const top=min(...profile.map(q=>q.t)),baseline=(car.wheels[0].y+car.wheels[1].y)*.5
  const sy=(H-R)/max(.1,baseline-top),pixelY=y=>1-(baseline-(y-R)/sy)
  const rawHeight=q=>R+(baseline-q.t)*sy
  const cab=profile.filter(q=>q.x>lo+span*.18&&q.x<lo+span*.82&&rawHeight(q)>H-.125*(H-R))
  let back=clip(((cab[0]?.x??.34)-lo)/span,.23,.47),front=clip(((cab.at(-1)?.x??.59)-lo)/span,.5,.75)
  const rearEnd=back-(truck?.04:.145),frontEnd=front+.14
  const belt=clip(R+(H-R)*.54,R+.14,H-.09)
  const sections=profile.map((q,i)=>{
    const u=(q.x-lo)/span,x=(u-.5)*L
    let roof=0
    for(let j=-2;j<=2;j++)roof+=rawHeight(profile[clip(i+j,0,profile.length-1)])*(3-abs(j))/9
    // A wing is detached from the deck instead of extruding the drawn struts as a wall.
    if(sport&&u<.21)roof=min(roof,belt+.015)
    const outline=p.outline?.[i]
    if(outline&&!sport)roof=outline.hi
    let bottom=outline?.lo??clip(R+(baseline-q.d)*sy,C+.018,min(R+.06,roof-.09))
    const end=ease(.78,1,abs(x)/A)
    let bulge=0
    for(let k=0;k<2;k++){
      const dx=x-axles[k],radius=radii[k]+.05
      if(car.demo&&abs(dx)<radius)bottom=max(bottom,radii[k]+sqrt(radius*radius-dx*dx))
      bulge+=.03*Math.exp(-(dx*dx)/.145)
    }
    roof=max(roof,bottom+.085)
    const line=clip(belt,bottom+.025,roof-.02)
    const outer=B+.025+bulge-.105*end
    const cap=outer-.086-min(.159,max(0,roof-line)*.25)
    return {u,x,roof,bottom,outer,cap,line,q}
  })
  const sample=u=>sections[clip(Math.round(u*(sections.length-1)),0,sections.length-1)]
  const tint=solid(0xcfdfff,.25,.19,{map:windows,transparent:true,opacity:.36,depthWrite:false})
  for(const sign of [-1,1]){
    sheet(shell,decal,sections.map(({x,q,cap,outer,bottom,roof,line})=>{
      const pt=(y,z)=>[x,y,sign*z,q.x,pixelY(y)]
      return [pt(bottom,outer-.055),pt(mix(bottom,line,.23),outer-.005),pt(line-.008,outer),pt(line,outer-.022),pt(roof-.026,cap+.043),pt(roof,cap)]
    }),sign>0)
    const edge=sections.map(({x,outer,bottom})=>[x,bottom,sign*(outer-.053)])
    pipe(shell,carbon,edge,.028)
    pipe(shell,paint,sections.map(({x,cap,roof})=>[x,roof-.009,sign*cap]),.021)
    if(car.demo){
      // A translucent tinted reflection lets the hand-drawn windows show through.
      const pane=sections.filter(s=>s.u>rearEnd+.023&&s.u<frontEnd-.027&&s.roof>s.line+.066)
      sheet(shell,tint,pane.map(({x,u,outer,cap,line,roof})=>{
        const f=(u-rearEnd)/(frontEnd-rearEnd)
        return [[x,line+.025,sign*(outer-.014),f,0],[x,roof-.048,sign*(cap+.062),f,1]]
      }),sign>0)
      const mid=sample((back+front)*.5)
      if(mid.roof>mid.line+.09)pipe(shell,carbon,[[mid.x,mid.line,sign*mid.outer],[mid.x,mid.roof-.03,sign*(mid.cap+.065)]],.027)
    }
  }
  const capPoint=(s,z,h=0)=>[s.x,s.roof+.054*(1-z*z)+h,s.cap*z,s.u,(z+1)/2]
  sheet(shell,paint,sections.map(s=>[-1,-.93,-.7,-.3,0,.3,.7,.93,1].map(z=>capPoint(s,z))))
  sheet(shell,carbon,sections.map(s=>[[s.x,s.bottom,-s.outer+.055],[s.x,s.bottom,s.outer-.055]]),true)
  for(const [start,end] of [[rearEnd,back],[front,frontEnd]]){
    const pane=sections.filter(s=>s.u>=start&&s.u<=end)
    if(pane.length<3||abs(pane[0].roof-pane.at(-1).roof)<.08)continue
    sheet(shell,glass,pane.map(s=>Array.from({length:13},(_,i)=>{
      const v=(s.u-pane[0].u)/(pane.at(-1).u-pane[0].u)
      return [...capPoint(s,(i/6-1)*.92,.013).slice(0,3),i/12,start===front?1-v:v]
    })))
  }
  if(car.demo){
    const hood=sections.filter(s=>s.u>=frontEnd)
    for(const s of [-1,1]){
      sheet(shell,truck?chrome:rim,hood.map(p=>[capPoint(p,.04*s,.008),capPoint(p,.16*s,.008)]))
      const vents=hood.filter(t=>t.u>frontEnd+.033&&t.u<.897)
      sheet(shell,carbon,vents.map((p,i)=>{
        const k=i/(vents.length-1)
        return [capPoint(p,(.33+.15*k)*s,.007),capPoint(p,(.69-.04*k)*s,.007)]
      }))
      for(let j=1;j<vents.length-1;j+=2){
        const k=j/(vents.length-1),p=vents[j]
        pipe(shell,metal,[capPoint(p,(.35+.15*k)*s,.017),capPoint(p,(.67-.04*k)*s,.017)],.012)
      }
    }
  }

  // Undertray, door sills and aero trim.
  box(shell,carbon,0,C+.089,0,L-.11,.166,W-.52,.044)
  const rearGap=axles[0]+radii[0],frontGap=axles[1]-radii[1],gap=max(.15,frontGap-rearGap)
  // The two arches are connected by the chassis, even with both wheels airborne.
  // Vertical dampers stay on the body while shafts ride with the axle below.
  for(let i=0;i<2;i++){
    const r=radii[i],x=axles[i]
    const arch=sections.filter(s=>abs(s.x-x)<r+.067)
    for(const s of [-1,1]){
      const z=s*(B-.32)
      sheet(shell,grille,arch.map(p=>[[p.x,C+.04,z],[p.x,p.bottom+.003,z]]),s>0)
      const springZ=s*(B-.265)
      shape(shell,metal,new T.CylinderGeometry(.055,.055,.69*r,12),x,1.63*r,springZ)
      const coil=Array.from({length:53},(_,j)=>{
        const angle=j*TAU/9
        return [x+.095*cos(angle),1.19*r+r*.73*j/52,springZ+.08*sin(angle)]
      })
      pipe(shell,rim,coil,.013,4)
    }
  }
  for(const s of [-1,1]){
    const center=(rearGap+frontGap)*.5
    box(shell,paint,center,(C+R)*.5,s*(B-.1),gap+.05,max(.11,R-C+.12),.19,.04)
    box(shell,carbon,center,C+.013,s*(B-.02),gap+.07,.096,.18,.025)
    box(shell,truck?chrome:rim,center,C+.061,s*(B+.041),gap,.019,.058)
    const door=sample(.426)
    box(shell,carbon,door.x,door.line-.11,s*(door.outer+.012),.166,.033,.02,.008)
    box(shell,chrome,door.x,door.line-.1,s*(door.outer+.021),.117,.012,.02)
    const mirror=sample(frontEnd-.047)
    pipe(shell,carbon,[[mirror.x,mirror.line-.063,s*(mirror.outer-.044)],[mirror.x-.076,mirror.line+.034,s*(B+.106)]],.027)
    box(shell,paint,mirror.x-.073,mirror.line+.05,s*(B+.124),.146,.115,.218,.048)
    box(shell,glass,mirror.x-.14,mirror.line+.049,s*(B+.124),.017,.079,.169,.008)
    box(shell,ember,mirror.x,mirror.line+.032,s*(B+.127),.008,.012,.147)
  }
  for(const dir of [-1,1]){
    const nose=dir>0
    const end=nose?sections.at(-1):sections[0], hw=end.outer
    const x=A*dir,height=max(end.roof-.014,C+.43)
    const base=height-.123,bumper=C+.071
    const bumperWidth=2*hw+.121
    // Close the rounded end of the roof just above the bumper.
    sheet(shell,paint,Array.from({length:13},(_,j)=>{
      const z=j/6-1
      return [[x,min(end.roof-.056,base),z*(hw-.019)],capPoint(end,z)]
    }),!nose)
    box(shell,paint,x-dir*.069,(height+C)/2,0,.203,height-C,2*hw+.035,.075)
    // Continue the bumper behind the sills, up to each tyre opening.
    const k=nose?1:0, run=clip(A-abs(axles[k])-radii[k]-.05,.05,.48)
    box(shell,paint,dir*(A-run/2-.032),(C+min(end.bottom+.093,height))*.5,0,run,max(.14,min(end.bottom+.093,height)-C),2*hw-.035,.043)
    box(shell,carbon,x-dir*.018,bumper,0,.283,.111,bumperWidth,.028)
    box(shell,truck?chrome:paint,x+dir*.108,bumper+.023,0,.043,.027,bumperWidth-.04,.008)
    if(nose){
      const grillY=(bumper+base)*.5,grillH=max(.1,base-bumper-.045)
      box(shell,grille,x+.031,grillY,0,.056,grillH,hw*.99,.03)
      if(truck)for(let j=-4;j<=4;j++)box(shell,metal,x+.061,grillY,hw*j*.092,.022,grillH*.9,.033)
      else for(let j=0;j<5;j++)box(shell,metal,x+.061,grillY+(j-2)*grillH/5,0,.015,.011,hw*.89)
      box(shell,carbon,x+.036,base+.009,0,.062,.105,hw*1.41,.03)
      box(shell,chrome,x+.078,base+.021,0,.021,.065,.065).rotation.x=.785
      for(const s of [-1,1]){
        const mid=s*hw*.667
        box(shell,carbon,x+.042,base+.005,mid,.097,.171,hw*.57,.04).rotation.x=-s*.106
        box(shell,glass,x+.087,base+.009,mid,.015,.12,hw*.49,.007).rotation.x=-s*.106
        box(shell,lamp,x+.104,base+.044,mid,.021,.032,hw*.496,.009).rotation.x=-s*.106
        box(shell,accent,x+.103,base+.009,mid+s*.01,.018,.012,hw*.438).rotation.x=-s*.106
        for(let i=0;i<3;i++)box(shell,lamp,x+.101,base-.024,mid+s*(i-1)*.063,.014,.032,.035).rotation.x=-.35*s
        box(shell,ember,x+.071,base+.033,s*hw*.957,.031,.06,.034,.014)
        glow(x+.13,base+.036,mid,0x95ddff,1.33,.87,.52)
        glow(x+.135,base+.042,mid,0xfffcdd,1.14,.28,.84)
        const channel=hw*.735*s
        box(shell,grille,x+.045,grillY-.035,channel,.06,grillH*.77,hw*.335,.021)
        for(let j=-1;j<2;j++)box(shell,metal,x+.078,grillY-.04+j*.037,channel,.019,.015,hw*.29)
        if(!truck){
          const bY=bumper+.061
          pipe(shell,carbon,[[x+.08,bY,s*hw*.97],[x+.104,bY,s*hw*.61],[x+.084,grillY+.025,s*hw*.51],[x+.067,base-.034,s*hw*.421]],.026)
          box(shell,paint,x+.101,grillY-.021,s*hw*.533,.037,grillH*.95,.034).rotation.x=.31*s
        }
      }
    }else{
      box(shell,carbon,x-.031,base,0,.09,.19,2*hw,.044)
      box(shell,red,x-.083,base+.035,0,.019,.025,1.85*hw,.009)
      for(const s of [-1,1]){
        const mid=s*hw*.719
        for(let i=-1;i<=1;i++)box(shell,red,x-.084,base-.014,mid+s*.091*i,.018,.085,.044,.008).rotation.x=s*.38
        glow(x-.118,base+.008,mid,0xff1a39,1.51,.59,.63)
        const y=C+.158
        box(shell,grille,x-.051,y,s*hw*.69,.113,.155,.368,.043)
        for(const z of [-.066,.066]){
          const out=s*hw*.69+z
          shape(shell,chrome,new T.CylinderGeometry(.065,.065,.075,24),x-.107,y,out).rotation.z=PI/2
          shape(shell,grille,new T.CylinderGeometry(.051,.051,.08,24),x-.109,y,out).rotation.z=PI/2
        }
      }
      for(let j=-3;j<=3;j++)box(shell,grille,x-.02,bumper-.027,j*.116,.215,.106,.017).rotation.z=.15
      const plateY=(bumper+base)*.5-.02
      box(shell,carbon,x-.039,plateY,0,.087,.193,.527,.032)
      box(shell,metal,x-.042,plateY+.091,0,.095,.028,.525,.011)
      // Recessed diffuser and inset cooling bars under the continuous tail light.
      box(shell,carbon,x-.031,C+.108,0,.101,.142,hw*1.74,.043)
      for(const s of [-1,1]){
        if(base-bumper>.47){
          const z=s*hw*.68
          if(truck){
            box(shell,chrome,x-.046,plateY+.041,z,.033,.026,.188,.009)
            box(shell,carbon,x-.046,plateY,z,.029,.021,.188,.009)
          }else{
            box(shell,grille,x-.037,plateY,z,.051,.157,.357,.038)
            for(let j=-1;j<2;j++)box(shell,metal,x-.067,plateY+j*.038,z,.016,.009,.305)
          }
          box(shell,red,x-.072,plateY-.113,z,.014,.021,.24,.005)
        }
      }
      box(shell,chrome,x-.084,base-.017,0,.018,.058,.058).rotation.x=.785
      const plate=texture(384,128,(g,w,h)=>{
        g.fillStyle='#100e26';g.fillRect(0,0,w,h)
        g.strokeStyle='#ffae49';g.lineWidth=8;g.strokeRect(4,4,w-8,h-8)
        g.fillStyle='#fff2be';g.textAlign='center';g.textBaseline='middle'
        g.font='900 72px Arial';g.fillText('RUSH  0'+(index+1),w/2,h*.54)
      })
      shape(shell,flat(0xffffff,{map:plate}),new T.PlaneGeometry(.437,.146),x-.091,plateY,0).rotation.y=-PI/2
    }
  }

  if(sport){
    const pos=-A+.286,base=sample(.071).roof
    const elevation=base+.322
    for(const s of [-1,1]){
      box(shell,carbon,pos+.032,base+.141,s*B*.62,.108,.39,.048,.009).rotation.z=.27
      box(shell,paint,pos,elevation,s*(B+.008),.324,.16,.048,.019).rotation.z=-.12
    }
    box(shell,carbon,pos,elevation,0,.254,.051,W,.021).rotation.z=-.1
    box(shell,paint,pos-.113,elevation+.05,0,.04,.055,W,.015)
  }
  if(truck){
    const deck=sample(.138).roof
    for(const s of [-1,1])box(shell,carbon,-A+.55,deck+.022,s*(B-.124),.95,.067,.067,.022)
    box(shell,carbon,-A+.61,deck+.042,0,.936,.034,W-.36,.014)
    for(let i=0;i<7;i++)box(shell,metal,-A+.19+.129*i,deck+.061,0,.017,.012,W-.42)
    const roofX=sample(.438).x
    box(shell,carbon,roofX,H+.106,0,.157,.157,W-.39,.048)
    for(let i=-4;i<=4;i++)box(shell,lamp,roofX+.08,H+.102,i*.145,.03,.067,.106,.012)
    for(const s of [-1,1])glow(roofX+.119,H+.103,s*.368,0x97eaff,1.27,.362,.48)
  }
  batch(shell)

  // Lathed sidewalls, patterned tread, brake discs and split-spoke forged rims.
  // Axle compression and angular position are sampled from the solver.
  for(let i=0;i<2;i++){
    const r=radii[i],d=clip(.59*r,.19,.367),hw=d*.5
    const carrier=add(root,new T.Group(),axles[i],r,0)
    const flex=new T.Group(),pair=add(flex,new T.Group())
    tyres.push({carrier,pair,flex})
    shape(carrier,carbon,new T.CylinderGeometry(.051,.051,W-.05,12)).rotation.x=PI/2
    for(const s of [-1,1]){
      const z=s*(B-.265)
      shape(carrier,chrome,new T.CylinderGeometry(.024,.024,r*.68,8),0,.28*r,z)
      box(carrier,paint,-r*.375,0,s*(B+.079),r*.139,r*.366,.019,.009)
    }
    batch(carrier);carrier.add(flex)
    // The full photos sit on both doors. Tyres with angular shoulders pass
    // outside the sill, so rotating corners never eat the child's drawing.
    const edge=car.demo&&!contours[i]?B+.113:B+.115+d*.73,zc=edge-hw
    const treadPath=[[.61,-1],[.81,-1],[.91,-.966],[.972,-.86],[1,-.66],[1,.66],[.972,.86],[.91,.966],[.81,1],[.61,1]]
    const polygon=contours[i]?.length>=3?contours[i]:null
    const tyre=polygon?null:new T.LatheGeometry(treadPath.map(([rad,y])=>new T.Vector2(rad*r,hw*y)),48)
    tyre?.rotateX(PI/2)
    const w=car.wheels[i],image=car.image
    const paintWheel=!car.demo?solid(0xffffff,.03,.44,{map:texture(384,384,(g,W,H)=>{
      const h=w.r*image.width*swing[i]/r
      g.fillStyle='#212238';g.fillRect(0,0,W,H)
      g.drawImage(image,w.x*image.width-h,w.y*image.height-h,2*h,2*h,0,0,W,H)
    })}):null
    for(const s of [-1,1]){
      const zz=zc*s
      if(polygon){
        // Use the physical contact contour itself, measured in metres. Only
        // round the shoulders in the depth axis, never the running edges.
        const loop=[...polygon,polygon[0]]
        const section=(q,u,v)=>[u*q.x,u*q.y,zz+s*hw*v]
        sheet(pair,rubber,loop.map(q=>[[.01,-1],[.92,-1],[1,-.77],[1,.77],[.92,1],[.01,1]].map(([u,v])=>section(q,u,v))))
        sheet(pair,rim,loop.map(q=>[section(q,.88,1.015),section(q,.94,1.012)]))
        for(let j=1;j<loop.length;j++){
          const a=loop[j-1],b=loop[j],dx=b.x-a.x,dy=b.y-a.y
          for(let k=0,n=Math.round(Math.hypot(dx,dy)/.11);k<n;k++){
            const t=(k+.5)/n
            box(pair,metal,mix(a.x,b.x,t),mix(a.y,b.y,t),zz,.019,.009,d*.69).rotation.z=Math.atan2(dy,dx)
          }
        }
      }else shape(pair,rubber,tyre,0,0,zz)
      const disc=(m,rad,h,f)=>shape(pair,m,new T.CylinderGeometry(rad*r,rad*r,h,40),0,0,s*(edge+f)).rotation.x=PI/2
      const ring=(m,rad,thick,f)=>shape(pair,m,new T.TorusGeometry(rad*r,thick*r,6,40),0,0,s*(edge+f))
      disc(grille,.645,d*.71,-hw)
      disc(metal,.532,.021,-.054)
      ring(chrome,.64,.029,-.001)
      if(!polygon)ring(carbon,.764,.013,.002)
      ring(metal,.44,.009,-.038)
      disc(rim,.169,.057,-.015)
      disc(carbon,.113,.037,.008)
      disc(chrome,.068,.018,.026)
      if(!polygon)for(let j=0;j<32;j++){
        const a=j*TAU/32
        box(pair,rubber,r*cos(a),r*sin(a),zz,r*.014,r*.087,d*.768).rotation.z=a
      }
      for(let j=0;j<(truck?6:8);j++){
        const a=j*TAU/(truck?6:8)
        for(const q of [-1,1]){
          const t=a+q*.087
          box(pair,rim,.383*r*cos(t),.383*r*sin(t),s*(edge-.012),r*.512,r*.063,.044).rotation.z=t+.147*q
        }
        shape(pair,chrome,new T.CylinderGeometry(.012,.012,.021,7),.136*r*cos(a),.136*r*sin(a),s*(edge+.018)).rotation.x=PI/2
      }
      if(paintWheel){
        const loop=polygon||Array.from({length:48},(_,j)=>({x:r*cos(j*TAU/48),y:r*sin(j*TAU/48)}))
        const face=new T.ShapeGeometry(new T.Shape(loop.map(q=>new T.Vector2(q.x*.862,q.y*.862))))
        const {position,uv}=face.attributes
        for(let j=0;j<uv.count;j++)uv.setXY(j,.5+position.getX(j)/(2*swing[i]),.5+position.getY(j)/(2*swing[i]))
        shape(pair,paintWheel,face,0,0,s*(edge+.035))
      }
    }
    batch(pair)
  }
  const shade=add(root,new T.Group())
  const contact=flat(0x100b1a,{transparent:true,opacity:.91,depthWrite:false,
    map:radial([[0,1],[.5,.95],[.71,.67],[1,0]])})
  const under=flat(index?0x22b3ff:0xff2045,{transparent:true,opacity:.285,depthWrite:false,blending:T.AdditiveBlending,map:flareMap})
  const beam=flat(0xa6ddff,{transparent:true,opacity:.34,depthWrite:false,blending:T.AdditiveBlending,map:flareMap})
  const tail=flat(0xff1431,{transparent:true,opacity:.48,depthWrite:false,blending:T.AdditiveBlending,map:flareMap})
  const plane=(m,x,z,w,d,height)=>shape(shade,m,new T.PlaneGeometry(w,d),x,height,z).rotation.x=-PI/2
  plane(contact,0,0,L*1.55,W*1.86,.015)
  for(const s of [-1,1]){
    plane(under,0,s*B,L*1.294,1.25,.023)
    plane(beam,A+1.334,s*B*.63,4.14,1.228,.022)
    plane(tail,-A-.46,s*B*.63,2.405,.863,.022)
    for(const axle of axles)plane(contact,axle,s*(B-.029),1.25,.69,.018)
  }
  batch(shade)
  function update(state,t,z=0){
    const {x,y,pitch}=state
    root.position.set(x,y,z);root.rotation.z=pitch
    for(let i=0;i<2;i++){
      const load=(state.load?.[i]??0)/(p.mass*4.905)
      const squash=clip((load-.83)*.035,0,.135)
      tyres[i].flex.scale.set(1+.36*squash,1-squash,1+.63*squash)
      tyres[i].carrier.position.y=state.wheels[i]-radii[i]*squash
      tyres[i].pair.rotation.z=state.spin?.[i]??-x/radii[i]
    }
    windows.offset.x=.12*sin(.57*t+index)+.012*x
    const ground=state.support==='bridge'?track.bridge.y+(x-track.bridge.pivot)*Math.tan(state.bridge):
      state.support==='train'?track.train.y:state.support==='pit'?track.train.pit:road(x,state.support),dy=ground-y,fade=1/(1+max(0,-dy)*1.3)
    shade.position.set(sin(pitch)*dy,cos(pitch)*dy,0)
    shade.visible=!state.air
    shade.rotation.z=(state.support==='bridge'?state.bridge:Math.atan((road(x+.88,state.support)-road(x-.88,state.support))/1.76))-pitch
    contact.opacity=.9*sqrt(fade);under.opacity=.46*fade;beam.opacity=.32*fade;tail.opacity=.52*fade
  }
  function dispose(){
    const assets=new Set()
    root.traverse(o=>{
      if(o.isMesh)assets.add(o.geometry)
      if(o.material){assets.add(o.material);if(o.material.map)assets.add(o.material.map)}
    })
    for(const o of assets)o.dispose()
    root.removeFromParent()
  }
  return {root,update,dispose}
}
