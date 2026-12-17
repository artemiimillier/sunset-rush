// Canvas fallback. Project the same recorded poses into two adjacent lanes.
import {spec,road,track,FINISH} from './physics.js'

const {sin,cos,abs,min,max,PI,floor}=Math
const {bridge:b,mud,water,train:q,paper}=track
const lane=i=>i?-2.05:2.05
const rgb=i=>i?'#62f9ff':'#ff5381'
const random=n=>{const x=sin(n*78.23)*4938; return x-floor(x)}
function gradient(g,y,h,...colors) {
  const bg=g.createLinearGradient(0,y,0,y+h)
  colors.forEach((v,i)=>bg.addColorStop(i/(colors.length-1),v))
  return bg
}
function shape(g,points,color,stroke,width=1) {
  g.beginPath()
  for (const [x,y] of points) g.lineTo(x,y)
  if (color) {g.closePath();g.fillStyle=color;g.fill()}
  if (stroke) {g.lineWidth=width;g.strokeStyle=stroke;g.stroke()}
}
function orb(g,x,y,r,color) {
  g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,2*PI);g.fill()
}
function halo(g,x,y,r,color) {
  const h=g.createRadialGradient(x,y,0,x,y,r)
  h.addColorStop(0,color);h.addColorStop(1,color.slice(0,7)+'00')
  orb(g,x,y,r,h)
}

// Cache a seamless strip of harbour lights. Only its scroll rate varies.
function skyline(seed) {
  const canvas=document.createElement('canvas'),g=canvas.getContext('2d')
  canvas.width=1440;canvas.height=420
  for(let x=0;x<1440;) {
    const n=x+seed,w=30+floor(random(n)*75),h=40+floor(random(n-6)*274),y=420-h
    g.fillStyle=seed?'#181634':'#3e2d68';g.fillRect(x,y,w,h)
    g.fillStyle=seed?'#282049':'#453675';g.fillRect(x,y,w*.18,h)
    if(h>210) {
      g.fillRect(x+8,y-18,w-19,19)
      g.fillRect(x+w*.5,y-59,2,47)
      orb(g,x+w*.5,y-59,2.4,'#ff6898')
    }
    const neon=[ '#64eaff','#fc629f','#ffc988','#9d93ff' ][floor(random(n+1)*4)]
    g.fillStyle=neon
    if(seed)g.fillRect(x+4,y+3,w-7,3)
    for(let k=x+7;k<x+w-5;k+=9) for(let j=y+15;j<419;j+=13) {
      const r=random(k+j*3)
      if(r>.49) {g.globalAlpha=r*r;g.fillRect(k,j,4,6)}
    }
    g.globalAlpha=1
    x+=w+3
  }
  return canvas
}
function sky(g,W,H,t,x,city,base) {
  const k=min(W,H),line=base+.05*k
  g.fillStyle=gradient(g,0,line,'#0b0925','#292160','#704a9c','#ffa0a6')
  g.fillRect(0,0,W,H)
  for(let j=0;j<90;j++) {
    g.fillStyle='#fffd';g.fillRect(random(j+7)*W,random(317+j)*line,1+j%2,1+j%2)
  }
  const u=W*.72+.05*k*sin(t*.09),v=line*.41
  halo(g,u,v,k*.28,'#a8cdff9c')
  orb(g,u,v,k*.062,'#fff9ee')
  g.fillStyle=gradient(g,line,H-line,'#54457d','#161831','#120e23');g.fillRect(0,line,W,H-line)
  for(const [j,layer] of city.entries()) {
    const w=k*(j?1.26:1.75),h=w*420/1440
    const off=((x*(j?6:1.75))%w+w)%w
    for(let a=-off;a<W;a+=w) {
      g.drawImage(layer,a,line-h,w+1,h)
      g.save();g.translate(a,line);g.scale(1,-.82);g.globalAlpha=.38
      g.drawImage(layer,0,-h,w+1,h);g.restore()
    }
  }
  for(let j=0;j<110;j++) {
    const y=line+random(j+530)*(H-line)
    g.fillStyle=j%4?'#23204677':'#a3dfff50'
    g.fillRect(random(j*8)*W+sin(j+t*2)*4,y,random(j)*k*.13,1.3)
  }
}
function model(car) {
  const p=spec(car), top=min(...car.profile.map(q=>q.t))
  const hub=(car.wheels[0].y+car.wheels[1].y)/2
  const R=(p.radii[0]+p.radii[1])/2
  const sy=(p.height-R)/max(.05,hub-top)
  const span=car.profile.at(-1).x-car.profile[0].x
  const contour=[...p.outline.map(q=>[q.x,q.hi]), ...p.outline.slice().reverse().map(q=>[q.x,q.lo])]
  return {p,car,contour,sy,hub,R,span}
}
function tyre(g,m,i,s) {
  const {p,car}=m,r=p.radii[i],points=p.contours[i]
  g.save();g.translate(p.axles[i],s.wheels[i]);g.rotate(s.spin[i])
  if(points)shape(g,points.map(v=>[v.x,v.y]),'#121224')
  else orb(g,0,0,r,'#121224')
  g.strokeStyle='#8c8fa2';g.lineWidth=.024;g.stroke();g.clip()
  const src=car.image,w=car.wheels[i]
  g.save();g.scale(1,-1)
  g.drawImage(src,(w.x-w.r)*src.width,w.y*src.height-w.r*src.width,2*w.r*src.width,2*w.r*src.width,-r,-r,r*2,r*2)
  g.restore()
  orb(g,0,0,r*.34,'#272139')
  for(let j=0;j<5;j++) {
    g.rotate(PI*.4);g.fillStyle='#d3e2f7';g.fillRect(-.026,0,.052,r*.32)
  }
  orb(g,0,0,r*.13,'#fff3af')
  g.restore()
}

function vehicle(g,m,s,z,P,reflection=false) {
  const {p,car,contour,sy,hub,R,span}=m
  const face=z+p.width*.5
  const [x,y]=P(s.x,s.y,face),a=P(s.x+1,s.y,face),v=P(s.x,s.y+1,face)
  const far=P(s.x,s.y,face-p.width)
  g.save()
  if(reflection){g.translate(0,2*y);g.scale(1,-1);g.globalAlpha=.18}
  const dx=far[0]-x,dy=far[1]-y
  const layer=(u,fn)=>{
    g.save();g.transform(a[0]-x,a[1]-y,v[0]-x,v[1]-y,x+dx*u,y+dy*u)
    g.rotate(s.pitch);fn();g.restore()
  }
  layer(1,()=>{tyre(g,m,0,s);tyre(g,m,1,s)})
  const n=reflection?1:9
  for(let j=n;j>0;j--) layer(j/n,()=>{
    shape(g,contour,car.color,j===n?'#0f1325':car.color,.04)
    shape(g,contour,gradient(g,0,p.height,'#0a1a427e','#0f174e44','#bceaff3b'))
  })
  layer(0,()=>{
    shape(g,contour,car.color,'#221936',.07)
    g.save();g.clip()
    g.scale(1,-1)
    g.drawImage(car.bodyImage||car.image,-p.length/2-car.profile[0].x*p.length/span,-R-hub*sy,p.length/span,sy)
    g.fillStyle=gradient(g,-p.height,p.height,'#c2faff5c','#ffffff00','#16103345')
    g.fillRect(-2.2,-p.height,4.4,p.height)
    g.restore()
    tyre(g,m,0,s);tyre(g,m,1,s)
    const lamp=(p.outline.at(-1).lo+p.outline.at(-1).hi)/2
    shape(g,[[2,lamp],[5.3,lamp+.36],[5.3,.04]],'#e4faff29')
    halo(g,2,lamp,.62,'#d7f8ffbd')
    g.fillStyle='#fff9d6';g.fillRect(1.82,lamp-.05,.28,.1)
    halo(g,-2,R,.46,'#ff275aab')
  })
  g.restore()
}

// From back to front: pit and moving roofs, lower traffic, then the deck.
function express(g,P,x0,x1,X) {
  if (x1<q.start || x0>q.exit) return
  const side=(a,y,w,h,color)=>shape(g,[P(a,y,4),P(a+w,y,4),P(a+w,y-h,4),P(a,y-h,4)],color)
  side(x0,q.y-4,x1-x0,.15,'#50516d')
  side(x0,q.pit,x1-x0,.8,'#1c1837')
  const count=Math.ceil(q.length/15),size=q.length/count
  for(let n=0;n<count;n++) {
    const x=X-q.length/2+size*n
    if(x>x1||x+size<x0)continue
    side(x,q.y,size-.08,3.8,'#28283f')
    side(x,q.y-2.45,size-.08,.7,'#eb6953')
    side(x,q.y-.22,size-.08,.08,'#9bfcff')
    shape(g,[P(x,q.y,-4),P(x+size-.07,q.y,-4),P(x+size-.07,q.y,4),P(x,q.y,4)],'#6a728a')
    for(let j=0;j<10;j++)side(x+.3+j*size/10,q.y-.64,size/10-.45,1.21,j%4?'#ffe6a8':'#433961')
  }
}
function strip(g,P,x0,x1,i,s,lower) {
  const z=lane(i),rail=z+2,edge=z-2
  const height=x=>lower?q.y:x>=b.start && x<b.end?b.y+(x-b.pivot)*Math.tan(s.bridge||0):road(x)
  const step=x1-x0>45?1:.5
  for(let x=x0;x<x1;x+=step) {
    if (lower ? x<q.exit||x>=q.merge : x>=q.start&&x<q.end) continue
    const h=height(x),y=height(x+step),deck=x>=b.start&&x<b.end
    const clay=x>=mud.start&&x<mud.end
    const a=P(x,h,edge),d=P(x,h,rail),c=P(x+step,y,rail)
    const col=deck?(x%1?'#987057':'#805640'):clay?'#624033':x%1?'#2a2a46':'#272943'
    shape(g,[a,P(x+step,y,edge),c,d],col,col,.85)
    shape(g,[d,c,P(x+step,y-.28,rail),P(x,h-.28,rail)],'#121628','#121628',.7)
    shape(g,[d,c],null,deck?'#ffcd76':rgb(i),1.9)
    if(x%3===0)shape(g,[P(x,h,z-1.6),P(x+step,y,z-1.6)],null,'#ecf6ff92',2)
    if(clay && mud.ribs.includes(x))shape(g,[a,d],null,'#bd8861',3)
    if(!lower && (x===FINISH||x===2)) {
      for(let j=0;j<8;j++){
        const l=edge+j*.5
        shape(g,[P(x,h,l),P(x+.48,h,l),P(x+.48,h,l+.5),P(x,h,l+.5)],j%2?'#fff':'#090921')
      }
    }
  }
  if(lower)return
  if(x0<b.pivot && x1>b.pivot){
    const p=P(b.pivot,b.y-.5,rail)
    orb(g,...p,abs(P(b.pivot+1,b.y,rail)[0]-p[0])*.72,'#e3923e')
    orb(g,...p,4,'#eee8ba')
  }
  for (let x=Math.ceil(x0/11)*11;x<x1;x+=11) {
    if (i===0||x>b.start&&x<b.end||x>q.start&&x<q.exit)continue
    const y=height(x),pt=P(x,y+3.45,edge)
    shape(g,[P(x,y,edge),P(x,y+3.45,edge),P(x+.5,y+3.45,edge)],null,'#75638f',2)
    halo(g,...pt,20,'#ffc980a8')
    orb(g,...pt,2.4,'#fff6b8')
  }
}
function sheet(g,P,m,s,i,t,race) {
  const age=s.broken?t-(race.events.find(e=>e.type==='tear'&&e.lane===i)?.t??0):0
  if (age>1)return
  const z=lane(i),x=paper.x+.8*(s.paper||0)
  const [u,v]=P(x,1.22,z),w=abs(P(x+3.9,3.2,z)[0]-u),h=w*.58
  const image=m.car.sheet||m.car.image
  g.save();g.globalAlpha=1-max(0,age)
  for(let k=0;k<8;k++) {
    const sign=k<4?-1:1
    g.drawImage(image,image.width*k/8,0,image.width/8,image.height,
      u+w*(k/8-.5+sign*age*.45),v-h*.50-age*h*random(k+8),w/8+.3,h)
  }
  g.restore()
}
function spray(g,P,s,i,t) {
  const z=lane(i)+1
  if(s.wet>0) {
    const l=water.start,r=water.end
    for(let x=max(l,floor(s.x-22));x<min(r,s.x+22);x++){
      const y=water.level+.05*sin(x+t*5)
      const a=P(x,y,z),c=P(x+1,y,z)
      shape(g,[a,c,P(x+1,-2.7,z),P(x,-2.7,z)],'#079fc473')
      shape(g,[a,c],null,'#adffffc5',2)
    }
  }
  if(!s.wet&&!s.mud)return
  for(let k=0;k<32;k++){
    const u=(t*1.6+random(k))%1
    const x=s.x+(k%2?1:-1)-u*min(4,s.v*.35)
    const h=(s.wet?.3:s.y+.16)+u*(1-u)*7*random(k+3)
    orb(g,...P(x,h,z),1+k%3,s.wet?'#c3fcffa3':'#ae7650')
  }
}
function camera(W,H,x,y,base,scale,yaw,tilt) {
  return (u,v,z)=>{
    const dx=u-x,depth=z+dx*yaw,d=scale/max(.6,1-.022*depth)
    return [W*.5+(dx-z*yaw)*d,base+(depth*tilt+y-v)*d]
  }
}

const parked=(m,x)=>({x,y:0,pitch:0,wheels:m.p.radii,spin:[0,0],v:0})
export function createView(canvas,cars) {
  const g=canvas.getContext('2d',{alpha:false}),city=[skyline(0),skyline(22)]
  const renderer={info:{render:{calls:0}}}
  const models=cars.map(model)
  let W,H,budget=1,orbit=0,grab
  function resize(){
    W=innerWidth;H=innerHeight
    const k=budget*min(1.7,devicePixelRatio||1,Math.sqrt(1500000/W/H))
    canvas.width=W*k;canvas.height=H*k;g.setTransform(k,0,0,k,0,0)
  }
  resize();addEventListener('resize',resize)
  canvas.onpointerdown=e=>{grab=e.clientX;canvas.setPointerCapture(e.pointerId)}
  canvas.onpointermove=e=>{if(grab!==undefined){orbit+=.009*(e.clientX-grab);grab=e.clientX}}
  canvas.onpointerup=canvas.onpointercancel=()=>{grab=undefined}
  function paint(t,st,mode,race,slow=-1,winner=-1) {
    const screen=!race,phone=W<H,hero=winner>=0
    const gap=abs(st[0].x-st[1].x),front=st[0].x>=st[1].x?0:1
    const lead=st[front],back=st[1-front]
    const train=!screen&&st.some(s=>s.x>q.start-6&&s.x<q.merge)
    // Keep the entire sheet in view before impact, long enough to recognise
    // the drawing. The split and the car passing through still use race time.
    const film=mode===0&&!screen&&st.findIndex(s=>!s.broken&&s.x>paper.x-28&&s.x<paper.x+1)
    const closeup=film===0||film===1
    const follow=hero?winner:closeup?film:mode===1||mode===2?mode-1:gap>(train?22:14)?
      (slow>=0?slow:lead.x>=FINISH?1-front:front):-1
    const target=st[follow]
    const x=closeup?paper.x-min(1.7,(paper.x-target.x)*.43):target?target.x:(lead.x+back.x)*.5
    const y=target?target.y:(lead.y+back.y)*.5
    const width=hero?7.3:screen?11.2:target?8.7:max(11,gap+8)
    const scale=min(W/(mode===3?width*1.3:width),H/(train?18:screen?10:9))
    const base=H*(phone?(screen?hero?.39:.362:.41):screen?.49:.54)
    const yaw=screen?.31+.28*sin(orbit+t*.27):train?.05:mode===3?.08:.3+.18*sin(t*.4)
    const P=camera(W,H,x,y,base,scale,yaw,screen?.45:train?.22:.34)
    const x0=floor(x-W/scale*.8-9),x1=x+W/scale*.8+9
    sky(g,W,H,t,x,city,base)
    if(train)express(g,P,x0,x1,st[0].trainX)
    for(const lower of train?[true,false]:[false]){
      for(const i of [1,0]){
        const s=st[i],m=models[i],z=lane(i)
        strip(g,P,x0,x1,i,s,lower)
        if(hero&&i!==winner)continue
        const under=train && (['lower','train','pit'].includes(s.support)
          || s.air&&s.x>q.start&&s.x<q.exit&&s.y<q.lip-1.2)
        if(under!==lower)continue
        if(abs(s.x-x)>W/scale+6){
          if(closeup&&i===film)sheet(g,P,m,s,i,t,race)
          continue
        }
        if(!s.air&&!s.mud&&!s.wet)vehicle(g,m,s,z,P,true)
        vehicle(g,m,s,z,P)
        if(race&&(!closeup||i===film)&&abs(x-paper.x)<W/scale)sheet(g,P,m,s,i,t,race)
        if(race)spray(g,P,s,i,t)
      }
    }
    renderer.info.render.calls++
  }
  return {
    renderer,change(i){models[i]=model(cars[i])},
    showGarage(t){paint(t,models.map((m,i)=>parked(m,i?1.8:-1.8)),0)},
    displayRace:paint,
    finishShot(i,t){paint(t,models.map((m,j)=>parked(m,FINISH+10+(i===j?0:-6))),0,null,-1,i)},
    shrink(){if(budget>.7){budget*=.85;resize()}},
    reset(){orbit=0;grab=undefined}
  }
}

export function preview(host,data,i) {
  const canvas=document.createElement('canvas'),m=model(data),s=parked(m,0)
  canvas.id='model';canvas.width=1060;canvas.height=510
  const g=canvas.getContext('2d')
  let angle=.42,grab
  const draw=()=>{
    g.clearRect(0,0,1060,510)
    vehicle(g,m,s,0,camera(1060,510,0,0,407,155,.63*sin(angle),.28))
  }
  canvas.onpointerdown=e=>{grab=e.clientX;canvas.setPointerCapture(e.pointerId)}
  canvas.onpointermove=e=>{if(grab!==undefined){angle+=.02*(e.clientX-grab);grab=e.clientX;draw()}}
  canvas.onpointerup=canvas.onpointercancel=()=>{grab=undefined}
  host.appendChild(canvas);draw()
}
