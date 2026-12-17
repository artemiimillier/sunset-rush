import * as T from 'three'
import {track,road,trainX} from './physics.js'
import {makeSpray} from './spray.js'
import {add,V,rng} from './scene-kit.js'

const {water,mud,bridge:b,train:q,paper}=track
const cyan=0x44efff,gold=0xffac37,steel=0x293147,iron=0x10182c,silver=0x9caedd
const lane=i=>i?-2.05:2.05
const rand=rng(78463)
const group=(scene,x=0,y=0,z=0)=>{const g=new T.Group();scene.add(g);g.position.set(x,y,z);return g}

function bridge(scene,builder,i){
  const deck=group(scene,b.pivot,b.y,lane(i)),{box,rod,finish}=builder(deck)
  const L=b.end-b.start,neon=i?cyan:gold
  for(let j=0;j<Math.ceil(L/.52);j++){
    const step=L/Math.ceil(L/.52),x=-L/2+(j+.5)*step
    box([0x945647,0xb07455,0xbd8560,0x966053][j%4],x,-.096,0,step-.015,.192,4.06)
    for(const z of [-1.77,1.77])box(steel,x,.001,z,.078,.012,.08)
  }
  for(const z of [-1.87,1.87]){
    box(iron,0,-.41,z,L,.55,.19)
    box(neon,0,-.19,z,L,.082,.39,true)
    for(let x=-L/2;x<L/2-.9;x+=1.2)box(silver,x+.6,-.46,z,1.25,.085,.29,false,(Math.round(x/1.2)%2?.38:-.38))
    rod(neon,V(0,-.64,0),V(0,-.64,z*1.14),1.35,true)
    rod(iron,V(0,-.64,0),V(0,-.64,z*1.2),.94)
  }
  finish()
  // The axle is fixed to the quay, not part of the rotating deck.
  const rock=add(deck,new T.IcosahedronGeometry(.245,0),new T.MeshStandardMaterial({color:0xedcc9a,roughness:.7}),0,.23,1.48)
  return (s,t,x)=>{
    deck.visible=Math.abs(b.pivot-x)<130
    deck.rotation.z=s.bridge||0
    rock.position.x=T.MathUtils.clamp(-Math.sin(deck.rotation.z)*89,-L/2,L/2)
    rock.rotation.z=-rock.position.x/.23
  }
}
function train(scene,builder){
  const convoy=group(scene,0,q.y-.019),{box,rod,finish}=builder(convoy)
  const count=Math.ceil(q.length/15),size=q.length/count
  for(let j=0;j<count;j++){
    const x=(j+.5)*size-q.length/2
    box(steel,x,-1.89,0,size-.1,3.47,7.88)
    box(silver,x,-.114,0,size-.036,.228,8.05)
    for(const side of [-1,1]){
      const z=side*3.976
      box(0xe98939,x,-2.61,z,size-.19,1.34,.09)
      box(cyan,x,-.49,z,size-.09,.085,.08,true)
      box(iron,x,-1.33,z,size-.39,1.39,.12)
      for(let k=0;k<11;k++){
        const wx=x+size*((k+.5)/11-.5)
        box(k%5===0?0x5f98b5:0xffe6aa,wx,-1.35,z*1.021,size/11-.19,.9,.07,true)
        box(0x584648,wx,-1.33,z*1.032,.053,.9,.026)
      }
      for(const d of [-1,1]){
        for(const u of [-.61,.61]){
          const ax=x+d*(size*.35+u)
          rod(iron,V(ax,-3.68,z*.85),V(ax,-3.68,z),1.07)
          rod(silver,V(ax,-3.68,z),V(ax,-3.68,z*1.032),.56)
        }
        box(0x24212d,x+d*size*.35,-3.68,z*.99,2.65,.23,.47)
      }
      box(j===count-1?0xffef99:0xff4422,x+size/2,-1.76,side*3.18,.19,.3,.85,true)
      for(let k=0;k<6;k++)box(0x565971,x+size*(k/6-.425),.004,side*3.21,.68,.01,.64)
    }
  }
  finish()
  return (s,t,x)=>{
    convoy.visible=Math.abs(x-(q.start+q.exit)/2)<260
    convoy.position.x=s.trainX??trainX(t)
  }
}
function screens(scene,i){
  const W=4.05,H=2.62
  const mesh=add(scene,new T.PlaneGeometry(W,H,16,10).toNonIndexed(),new T.MeshBasicMaterial({side:T.DoubleSide,toneMapped:false}),
    paper.x,H*.5+.04,lane(i))
  mesh.rotation.y=Math.PI/2
  const pos=mesh.geometry.attributes.position
  const src=pos.array.slice()
  const pieces=[]
  for(let j=0;j<pos.count;j+=3){
    const u=(pos.getX(j)+pos.getX(j+1)+pos.getX(j+2))/3
    const v=(pos.getY(j)+pos.getY(j+1)+pos.getY(j+2))/3
    pieces.push({j,u,v,spin:(rand()-.5)*27,lift:rand()*8.3,flight:rand(),fan:rand()})
  }
  function change(c){
    mesh.material.map?.dispose()
    const texture=new T.CanvasTexture(c.sheet||c.image)
    texture.colorSpace=T.SRGBColorSpace
    texture.anisotropy=4
    mesh.material.map=texture;mesh.material.needsUpdate=true
  }
  function update(s,t,x,race){
    const tear=s.broken?(race?.events?.find(e=>e.type==='tear'&&e.lane===i)?.t??t):Infinity
    const age=Math.max(0,t-tear)
    mesh.visible=Math.abs(x-paper.x)<155&&age<1.6
    if(!mesh.visible)return
    const speed=Math.min(43,Math.abs(s.v))
    for(const {j,u,v,spin,lift,flight,fan} of pieces){
      const dt=Math.max(0,age-.025*(Math.abs(u)+Math.abs(v)))
      const rot=dt*spin,sn=Math.sin(rot),cs=Math.cos(rot)
      const du=dt*(4.4*fan+1)*Math.sign(u)
      const dv=dt*(lift+v*.85)-7.4*dt*dt
      const dz=speed*dt*(.24+.88*flight)*Math.exp(-dt*1.6)
      for(let n=j;n<j+3;n++){
        const a=src[n*3],b=src[n*3+1]
        const f=Math.max(0,1-(a*a/(W*W)+b*b/(H*H))*4)
        const curl=(a-u)*sn+(b-v)*cs
        pos.setXYZ(n,u+du+(a-u)*cs-(b-v)*sn,v+dv+curl*cs,(s.paper||0)*f+dz+curl*sn)
      }
    }
    pos.needsUpdate=true
  }
  return {change,update}
}
export function makeStages(scene,builder,vars){
  const {box,rod,finish}=builder(scene)
  // A continuous rock face closes the cut below the quayside while the
  // separate upper and lower roads remain free to overlap.
  box(0x0d3340,(water.start+water.end)*.5,-1.89,-5.69,water.end-water.start,3.77,.25)
  box(0x0f2235,(water.start+water.end)*.5,-1.89,5.69,water.end-water.start,3.77,.25)
  for(let x=water.start;x<water.end;x+=2.6){
    box(0x62daff,x,-1.03,-5.51,.068,1.37,.094,true)
    box(0x177290,x,-1.52,-5.54,.18,2.92,.17)
  }
  box(0x151d36,b.pivot,-1.87,0,b.end-b.start,2.86,11.06)
  box(0x192132,b.pivot,-2.36,-5.61,b.end-b.start,4.74,.22)
  box(0x0e1426,(q.start+q.merge)*.5,-5.3,-5.76,q.merge-q.start,10.6,.41)
  for(const x of mud.ribs){
    box(0x6a4838,x,road(x)-.042,0,.26,.092,9.3)
    for(const z of [-4.47,4.47])box(gold,x,road(x)+.017,z,.27,.055,.36,true)
  }
  const clay=new T.IcosahedronGeometry(1,0)
  const clods=builder(scene)
  const mat=new T.MeshPhongMaterial({shininess:12})
  for(let i=0;i<870;i++){
    const x=mud.start+rand()*(mud.end-mud.start)
    const z=(rand()-.5)*9.4
    const radius=.035+rand()**3*.17
    clods.item(clay,mat,i%3?0x744430:0x5c3324,x,road(x)-.033,z,radius*1.76,radius*.61,radius,0,rand()*6.2)
  }
  clods.finish()
  for(let x=mud.start;x<mud.end;x+=9.7){
    const y=rand()*2.2
    box(0x243b52,x,1.28,-7.95,9.46,2.56,3.3)
    for(let k=0;k<25;k++)box(0x44597e,x+9*(k/24-.5),1.28,-6.27,.14,2.42,.09)
    box(gold,x,2.51,-6.24,9.42,.055,.07,true)
  }
  box(iron,b.pivot,-.13,0,2.85,6.7,7.7)
  const length=q.exit-q.start+200,mid=(q.start+q.exit)*.5
  box(steel,(q.end+q.exit)*.5,q.lip-.32,0,q.exit-q.end,.42,10.87)
  box(iron,mid,q.pit-.1,0,length,.2,10.4)
  for(const z of [-3.6,3.6]){
    box(steel,mid,q.y-4.45,z,length,.32,.4)
    for(let x=q.start-55;x<q.exit+60;x+=14){
      box(iron,x,q.y-7.26,z,1.2,5.6,1.12)
      if(x>q.end&&x<q.exit&&z<0)box(steel,x,road(x)*.5,Math.sign(z)*4.84,1.25,road(x),.89)
    }
  }
  for(const z of [-4.34,4.34]){
    box(steel,paper.x,2.32,z,.3,4.64,.32)
    box(cyan,paper.x+.16,2.32,z,.06,4.64,.156,true)
  }
  box(iron,paper.x,4.63,0,.36,.19,9.16)
  box(gold,paper.x+.2,4.68,0,.051,.056,9.26,true)
  finish()
  const decks=[bridge(scene,builder,0),bridge(scene,builder,1)],express=train(scene,builder)
  const pages=[screens(scene,0),screens(scene,1)],spray=[makeSpray(scene,0),makeSpray(scene,1)]
  return {change:(i,c)=>pages[i].change(c),update(t,x,st,race){
    express(st[0],t,x)
    st.forEach((s,i)=>{decks[i](s,t,x);pages[i].update(s,t,x,race);spray[i](s,t)})
  }}
}
