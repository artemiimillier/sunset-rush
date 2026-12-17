import {spec} from './physics.js'
export const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(n,b))
export const seeded=s=>()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}
export function canvas(w,h){
 const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));return c
}
const tau=2*Math.PI
function cropImage(src,b,max=1040){
 const k=Math.min(max/b.w,max/b.h),o=canvas(b.w*k,b.h*k),g=o.getContext('2d')
 g.fillStyle='#fff';g.fillRect(0,0,o.width,o.height)
 g.drawImage(src,b.x,b.y,b.w,b.h,0,0,o.width,o.height)
 return o
}
// Estimate the paper level locally. Dark lines and saturated wax marks survive uneven lighting.
function scan(image,maxWidth=300){
 const k=Math.min(maxWidth/image.width,400/image.height),c=canvas(image.width*k,image.height*k)
 const w=c.width,h=c.height,g=c.getContext('2d',{willReadFrequently:true})
 g.drawImage(image,0,0,w,h)
 const rgba=g.getImageData(0,0,w,h).data,n=w*h,ink=new Uint8Array(n),luma=new Uint8Array(n),hist=new Int32Array(256)
 for(let i=0;i<n;i++)hist[luma[i]=(rgba[4*i]*3+rgba[4*i+1]*5+rgba[4*i+2]*2)/10]++
 let paper=255,count=0
 while(paper>75&&(count+=hist[paper])<n*.14)paper--
 const range=Math.round(Math.max(4,Math.min(w,h)*.044))
 for(let i=0;i<n;i++){
   const x=i%w,y=Math.floor(i/w),r=rgba[4*i],b=rgba[4*i+2],gr=rgba[4*i+1],sat=Math.max(r,b,gr)-Math.min(r,b,gr)
   let hi=0
   for(let j=-1;j<2;j++)for(let m=-1;m<2;m++)hi=Math.max(hi,luma[clamp(y+j*range,0,h-1)*w+clamp(x+m*range,0,w-1)])
   if(hi-luma[i]>24||luma[i]<paper*.64||sat>52&&Math.max(r,gr,b)>85)ink[i]=1
 }
 return {ink,w,h,rgba,luma,paper}
}
function bounds(image){
 const {ink,w,h}=scan(image,400),n=w*h,seen=new Uint8Array(n),queue=new Int32Array(n)
 let chosen=null,best=0
 const groups=[]
 for(let i=0;i<n;i++){
  if(!ink[i]||seen[i])continue
  let l=w,r=0,t=h,b=0,start=0,end=1
  queue[0]=i;seen[i]=1
  while(start<end){
    const p=queue[start++],x=p%w,y=(p/w)|0
    l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)
    for(let yy=Math.max(0,y-2);yy<=Math.min(h-1,y+2);yy++)for(let xx=Math.max(0,x-2);xx<=Math.min(w-1,x+2);xx++){
      const q=yy*w+xx;if(ink[q]&&!seen[q]){seen[q]=1;queue[end++]=q}
    }
  }
  if(end>12)groups.push([l,r,t,b])
  let score=Math.sqrt(end)*(r-l)*Math.sqrt(b-t)*(1.3-Math.abs((r+l)/w-1)*.52-Math.abs((t+b)/h-1)*.39)
  if([l<2,t<2,r>w-3,b>h-3].filter(Boolean).length>1)score*=.11
  if(score>best&&r-l>w*.12&&b-t>h*.055){chosen=[l,r,t,b];best=score}
 }
 if(!chosen)return {x:0,y:0,w:image.width,h:image.height}
 // Include disconnected wheel outlines just below an otherwise intact body.
 const [l,r,t]=chosen,span=r-l
 let b=chosen[3]
 for(const [x0,x1,y0,y1] of groups){
  if(x0<l-span*.06||x1>r+span*.06||y0<chosen[3]-span*.22||y0>chosen[3]+span*.13)continue
  if(x1-x0>span*.055&&x1-x0<span*.44&&y1-y0>span*.05&&y1-y0<span*.44)b=Math.max(b,y1)
 }
 const d=Math.max(2,(r-l)*.018),x0=clamp(l-d,0,w),x1=clamp(r+d,0,w),y0=clamp(t-d,0,h),y1=clamp(b+d,0,h)
 return {x:x0/w*image.width,y:y0/h*image.height,w:(x1-x0)*image.width/w,h:(y1-y0)*image.height/h}
}
// Local wheel coordinates use the same upward Y axis as the physics model.
export function outline(shape){
 return shape==='square'?[{x:-1,y:-1},{x:1,y:-1},{x:1,y:1},{x:-1,y:1}]:null
}
function wheelPath(g,a,b,r,contour){
 g.beginPath()
 if(contour?.length)for(const p of contour)g.lineTo(a+p.x*r,b-p.y*r)
 else g.arc(a,b,r,0,tau)
 g.closePath()
}
export function bodyImage(image,profile,wheels){
 const {width:w,height:h}=image,out=canvas(w,h),g=out.getContext('2d')
 g.beginPath()
 for(const p of profile)g.lineTo(w*p.x,h*p.t)
 for(let i=profile.length-1;i>=0;i--)g.lineTo(w*profile[i].x,h*profile[i].d)
 g.closePath();g.clip();g.drawImage(image,0,0)
 g.globalCompositeOperation='destination-out'
 for(const wheel of wheels){
  wheelPath(g,wheel.x*w,wheel.y*h,wheel.r*w*1.025,wheel.contour)
  g.fill()
 }
 return out
}
// The paper on each lane contains only that lane's selection. Preserve the
// proportions and colour of the original sheet, including faint double strokes.
export function makeSheet(image){
 const c=canvas(1024,576),g=c.getContext('2d')
 const k=Math.min(945/image.width,510/image.height),w=image.width*k,h=image.height*k
 g.fillStyle='#fffcf0';g.fillRect(0,0,c.width,c.height)
 g.drawImage(image,(c.width-w)/2,(c.height-h)/2,w,h)
 return c
}
// Fit two different perimeter models against the outer edge, favouring the
// exposed bottom over the top, which is often obscured by the body.
export function wheelsIn(image){
 const {ink,luma,w,h}=scan(image,200)
 const contrast=Float32Array.from(ink,(v,i)=>v*(.65+.35*(1-luma[i]/255)))
 const sample=(x,y)=>x<0||y<0||x>=w||y>=h?0:contrast[Math.floor(y)*w+Math.floor(x)]
 const dirs=Array.from({length:36},(_,k)=>{
  const t=tau*k/36,a=Math.cos(t),b=Math.sin(t)
  return [a,b,1/Math.max(Math.abs(a),Math.abs(b)),b>.08?1.45:.5]
 })
 return [0,1].map(side=>{
  let best=-Infinity,found
  function fit(x,y,r,square){
   let score=0
   for(const [a,b,d,weight] of dirs){
    const R=r*(square?d:1),u=x+a*R,v=y+b*R
    const edge=Math.max(sample(u,v),sample(u-a*1.5,v-b*1.5),sample(u+a,v+b))
    score+=weight*(edge-.88*sample(u+a*3.2,v+b*3.2))
   }
   score-=54*Math.abs((y+r)/h-.974)+10*Math.abs(x/w-(side?.78:.22))+9*Math.abs(r/w-.125)
   if(score>best){
    best=score;found={x,y,r,square}
   }
  }
  for(let r=Math.max(4,w*.05);r<=Math.min(w*.24,h*.44);r+=2){
   for(let x=Math.max(r,w*(side?.53:.06));x<=Math.min(w-r,w*(side?.95:.47));x+=2){
    for(let y=Math.max(h*.49,h-r-h*.26);y<=h-r+2;y+=2){
     fit(x,y,r,false);fit(x,y,r,true)
    }
   }
  }
  if(best<7)return {x:side?.78:.22,y:.76,r:clamp(.24*h/w,.065,.185),uncertain:true}
  const {x,y,r}=found
  for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++)for(let k=-2;k<=2;k++){
   fit(x+a,y+b,r+k,false);fit(x+a,y+b,r+k,true)
  }
  const contour=outline(found.square?'square':'circle')
  return {x:found.x/w,y:found.y/h,r:found.r/w,contour,uncertain:best<14}
 })
}
// Recover the upper and lower boundaries at each station along the car.
export function study(image,wheels){
 const {w,h,ink,luma,paper,rgba}=scan(image),cols=[],hist=Array.from({length:24},()=>[0,0,0,0])
 let details=0,area=0,seed=13
 for(let i=0;i<w*h;i++){
   const r=rgba[i*4],g=rgba[i*4+1],b=rgba[i*4+2],mx=Math.max(r,g,b),mn=Math.min(r,g,b),s=mx-mn
   if(ink[i])area++
   if(i>w&&i%w>0)details+=(Math.abs(luma[i]-luma[i-1])+Math.abs(luma[i]-luma[i-w]))/255
   if(i%73===0)seed=(Math.imul(seed,31)+luma[i])>>>0
   if(mx<65||s<38||!ink[i])continue
   const hue=mx===r?((g-b)/s+6)%6:mx===g?(b-r)/s+2:(r-g)/s+4
   const bin=hist[Math.round(hue*4)%24], weight=s*s*(.9+.3*(i/w)/h)
   bin[0]+=r*weight;bin[1]+=g*weight;bin[2]+=b*weight;bin[3]+=weight
 }
 let [r,g,b,n]=hist.sort((a,b)=>b[3]-a[3])[0]
 let col=n?[r/n,g/n,b/n].map(x=>Math.round(clamp(x*clamp(230/(paper+1),1,1.35),5,253))):[211,218,237]
 const color='#'+col.map(q=>q.toString(16).padStart(2,'0')).join('')
 let first=100,last=-1,topMin=1
 const base=clamp(wheels.reduce((v,e)=>v+e.y,0)/2+.03,.59,.9)
 for(let j=0;j<=96;j++){
   let t=h,bot=-1,x=Math.round(j*(w-1)/96)
   for(let y=0;y<h;y++)if(ink[y*w+x]||x>0&&ink[y*w+x-1]||x<w-1&&ink[y*w+x+1]){t=Math.min(t,y);bot=y}
   if(bot<0||bot-t<1){cols.push(null);continue}
   const xx=j/96
   if(wheels.some(w=>Math.abs(w.x-xx)<w.r*1.1)||bot/h>base+.14)bot=base*h
   cols.push([t/h,clamp(bot/h,Math.max(base-.13,t/h+.075),base+.08)])
   first=Math.min(j,first);last=j;topMin=Math.min(topMin,t/h)
 }
 const weak=last-first<38||area<w*h*.008||area>w*h*.97||Math.min(w,h)<4
 if(weak){first=0;last=96;topMin=.12}
 const profile=[]
 for(let j=first;j<=last;j++){
  const list=cols.slice(Math.max(first,j-2),Math.min(last+1,j+3)).filter(Boolean)
  const med=k=>list.map(x=>x[k]).sort((a,b)=>a-b)[Math.floor(list.length/2)]
  const prev=profile.at(-1),x=j/96
  let t=weak?clamp(.08+Math.max(0,Math.abs(x-.47)-.18)*1.7,.08,.51):med(0)??prev?.t??.45
  let d=weak?base:med(1)??prev?.d??base
  t=clamp(t,0,base-.075);d=clamp(d,t+.065,1)
  profile.push({x,t,d})
 }
 const aspect=clamp(h/w,.28,.96),wheel=clamp((wheels[0].r+wheels[1].r-.12)/.28),aero=clamp(1.47-(base-topMin)*aspect*1.88-profile.filter(p=>p.t<.26).length*.0036),art=clamp((details/(w*h)-.018)*9+.1)
 return {color,profile,aspect,wheel,aero,art,seed,weak}
}
function detected(src,box,image){
 if(src.wheelStamp?.every(w=>w.x-w.r>=box.x && w.x+w.r<=box.x+box.w && w.y>=box.y && w.y<=box.y+box.h)){
   return src.wheelStamp.map(w=>({x:(w.x-box.x)/box.w,y:(w.y-box.y)/box.h,r:w.r/box.w,contour:outline(w.shape)}))
 }
 return wheelsIn(image)
}
export function openEditor({source,index,panel,icon,preview,prev,replace,save}){
 let src=source||prev.source,B=source?bounds(src):{...prev.box},wheels=source?detected(src,B,cropImage(src,B)):prev.wheels.map(w=>({...w})),data,model
 panel('<h2>Машинка '+(index+1)+'</h2><button class="chip" id="toggle3D">3D</button><div class="editview"><canvas id="edit" width="1060" height="510"></canvas></div><div class="wheel-tools">   <div role="group" aria-label="Колесо"><button id="rear">Заднее</button><button id="front">Переднее</button></div>   <div role="group" aria-label="Форма колеса"><button id="circle">◯ Круг</button><button id="square">□ Квадрат</button></div>  </div><div class="tools"><button id="rotate" class="chip" title="Повернуть" aria-label="Повернуть">'+icon('rotate')+'</button><button id="flip" class="chip" title="Отразить" aria-label="Отразить">'+icon('flip')+'</button><button id="replace" class="secondary">Другое фото</button><label class="size">Размер<input type="range" min="4" max="25" step=".1" aria-label="Радиус выбранного колеса" id="radius"></label></div><p id="spin" hidden>Проведи пальцем или мышью по машинке, чтобы рассмотреть её со всех сторон.</p><p id="guide" class="hint">Нос машины вправо. Подвинь рамку и центры колёс. Выбери форму и размер каждого колеса.</p><div class="field"><label for="name">Имя</label><input id="name" maxlength="18" autocomplete="off"></div><div id="stats"></div><div id="skill"></div><button id="keep" class="go">Готово</button>'+(prev?'<div class="row"><button id="remove" class="link">Вернуть исходную машинку</button></div>':''),'editor')
 const $=s=>document.getElementById(s),c=$('edit'),ctx=c.getContext('2d'),radius=$('radius')
 $('name').value=prev?.name||'Машинка '+(index+1)
 let scale,ox,oy,pick=0,drag=null,coords,points
 function repaint(){
   const G=ctx,W=c.width,H=c.height
   scale=Math.min((W-44)/src.width,(H-36)/src.height);ox=(W-src.width*scale)*.5;oy=(H-src.height*scale)*.5
   G.clearRect(0,0,W,H);G.drawImage(src,ox,oy,src.width*scale,src.height*scale)
   const x=ox+B.x*scale,y=oy+B.y*scale,w=B.w*scale,h=B.h*scale
   G.beginPath();G.rect(0,0,W,H);G.rect(x,y,w,h);G.fillStyle='#03082494';G.fill('evenodd')
   G.strokeStyle='#ffcb1b';G.lineWidth=4;G.strokeRect(x,y,w,h)
   coords=[[x,y],[x+w,y],[x,y+h],[x+w,y+h]]
   for(const [a,b] of coords){G.fillStyle='#ffc90f';G.fillRect(a-10,b-10,20,20)}
   points=wheels.map((wheel,i)=>{
    const a=x+w*wheel.x,b=y+h*wheel.y,r=wheel.r*w
    wheelPath(G,a,b,r,wheel.contour);G.fillStyle=i===pick?'#ffc20035':'#0088ff33';G.fill()
    G.strokeStyle='#101529';G.lineWidth=8;G.stroke()
    G.strokeStyle=i===pick?'#ffcd15':'#72d5ff';G.lineWidth=5;G.stroke()
    G.beginPath();G.arc(a,b,8,0,tau);G.fillStyle=G.strokeStyle;G.fill();G.strokeStyle='#101529';G.lineWidth=2;G.stroke()
    return [a,b,r]
   })
   if(model){
    const p=data.profile,begin=p[0].x,span=p.at(-1).x-begin,hub=(wheels[0].y+wheels[1].y)/2
    const centerX=x+w*(begin+span*(.5+model.comX/model.length))
    const r=(model.radii[0]+model.radii[1])/2,top=Math.min(...p.map(q=>q.t))
    const centerY=y+h*clamp(hub-(model.comY-r)*(hub-top)/(model.height-r))
    G.save();G.translate(centerX,centerY)
    G.beginPath();G.arc(0,0,15,0,tau);G.fillStyle='#130f28';G.fill()
    G.strokeStyle='#51eeff';G.lineWidth=4;G.stroke()
    G.beginPath();G.moveTo(-9,0);G.lineTo(9,0);G.moveTo(0,-9);G.lineTo(0,9);G.stroke()
    G.restore()
   }
   radius.value=wheels[pick].r*100
   const square=wheels[pick].contour?.length===4
   for(const [id,value] of [['rear',pick===0],['front',pick===1],['circle',!square],['square',square]]){
    $(id).setAttribute('aria-pressed',String(value))
   }
   $('radius').setAttribute('aria-label',square?'Половина стороны колеса':'Радиус колеса')
 }
 function analyze(detect=false){
  const sameCrop=!source && src===prev.source && ['x','y','w','h'].every(k=>B[k]===prev.box[k])
  const same=sameCrop && prev.profile && wheels.every((w,i)=>w.x===prev.wheels[i].x && w.y===prev.wheels[i].y && w.r===prev.wheels[i].r)
  const image=sameCrop && prev.image || cropImage(src,B)
  if(detect && !sameCrop){wheels=detected(src,B,image)}
  const info=(same||(sameCrop&&prev.demo))?prev:study(image,wheels)
  data={...info,source:src,box:{...B},wheels,image}
  if(!source && prev.demo){data.demo=prev.demo;data.color=prev.color}
  model=spec(data)
  const fmt=(n,d=2)=>n.toFixed(d).replace('.',',')
  const values=['≈ '+Math.round(model.mass)+' кг',fmt(model.wheelbase)+' м',model.radii.map(r=>Math.round(r*100)).join(' / ')+' см',fmt(model.height,1)+' м']
  $('stats').innerHTML=values.map((s,i)=>'<div class="stat"><b>'+s+'</b>'+['Масса','База','Радиусы','Высота'][i]+'</div>').join('')
  $('skill').textContent=(info.weak?'Контур неясный. Используем базовую форму. ':'')+(wheels.some(w=>w.uncertain)?'Проверь положение колёс. ':'')+'Голубой крестик показывает центр масс. Длина машины 4,2 м.'
  repaint()
 }
 const pos=e=>{const b=c.getBoundingClientRect();return [(e.clientX-b.left)/b.width*c.width,(e.clientY-b.top)/b.height*c.height]}
 c.onpointerdown=e=>{
  const [x,y]=pos(e),d=([a,b])=>Math.hypot(x-a,y-b)
  const near=coords.findIndex(p=>d(p)<32),t=points.findIndex(p=>d(p)<Math.max(32,p[2]+10))
  drag={x,y,old:{...B},near,t:near<0?t:-1}
  if(drag.t>=0){pick=t;repaint()}
  c.setPointerCapture(e.pointerId)
 }
 c.onpointermove=e=>{
   if(!drag)return
   const [x,y]=pos(e),{old,near,t}=drag,dx=(x-drag.x)/scale,dy=(y-drag.y)/scale
   if(t>=0){
    wheels[t].x=clamp(((x-ox)/scale-B.x)/B.w,t?.5:.045,t?.955:.5)
    wheels[t].y=clamp(((y-oy)/scale-B.y)/B.h,.32,.96)
   }else if(near>=0){
     const mw=src.width*.085,mh=src.height*.065
     if(near%2)B.w=clamp(old.w+dx,mw,src.width-old.x)
     else{B.x=clamp(old.x+dx,0,old.x+old.w-mw);B.w=old.x+old.w-B.x}
     if(near>1)B.h=clamp(old.h+dy,mh,src.height-old.y)
     else{B.y=clamp(old.y+dy,0,old.y+old.h-mh);B.h=old.y+old.h-B.y}
   }else{B.x=clamp(old.x+dx,0,src.width-B.w);B.y=clamp(old.y+dy,0,src.height-B.h)}
   if(t>=0)wheels[t].uncertain=false
   repaint()
 }
 c.onpointerup=c.onpointercancel=()=>{if(drag){analyze(drag.t<0);drag=null}}
 for(const [i,key] of ['rear','front'].entries())$(key).onclick=()=>{pick=i;repaint()}
 for(const shape of ['circle','square'])$(shape).onclick=()=>{
  wheels[pick].contour=outline(shape);wheels[pick].uncertain=false
  analyze()
 }
 radius.oninput=()=>{wheels[pick].r=Number(radius.value)/100;analyze()}
 function prepare(){
  analyze()
  data.bodyImage=bodyImage(data.image,data.profile,wheels)
 }
 $('rotate').onclick=()=>{
  const dest=canvas(src.height,src.width),g=dest.getContext('2d');g.translate(dest.width,0);g.rotate(Math.PI/2);g.drawImage(src,0,0)
  B={x:src.height-B.y-B.h,y:B.x,w:B.h,h:B.w};src=dest;analyze(true)
 }
 $('flip').onclick=()=>{
   const dest=canvas(src.width,src.height),g=dest.getContext('2d');g.translate(dest.width,0);g.scale(-1,1);g.drawImage(src,0,0)
   B.x=src.width-B.x-B.w;wheels=wheels.reverse().map(p=>({...p,x:1-p.x}));src=dest;analyze()
 }
 $('toggle3D').onclick=()=>{
  const back=!!$('model')
  if(back)$('model').remove()
  else{
   prepare()
   try{preview(c.parentNode,data,index)}catch(e){$('guide').textContent='Для просмотра в 3D нужен браузер с поддержкой WebGL 2.';return}
  }
  $('toggle3D').textContent=back?'3D':'Фото'
  c.hidden=!back;$('guide').hidden=!back;$('spin').hidden=back
  document.querySelector('.tools').hidden=!back
  document.querySelector('.wheel-tools').hidden=!back
 }
 $('keep').onclick=()=>{prepare();save({...data,name:$('name').value.trim()||'Машинка '+(index+1)})}
 $('replace').onclick=replace;if(prev)$('remove').onclick=()=>save(null)
 analyze()
}



// Nominal 300 px scans of the two supplied crayon drawings in Chrome on
// Windows. Store the sampled roof and sill, so device antialiasing can
// change the texture without changing the solid. Sill runs are [count, y].
const demoScans=[
 {height:133,roof:[
   14,14,14,15,15,15,15,15,15,15,15,16,16,16,16,16,16,38,38,38,35,32,30,27,25,22,20,17,15,13,10,7,
   6,6,6,6,6,7,7,7,7,7,7,7,7,7,7,7,7,8,8,8,8,8,8,8,8,8,9,12,15,19,22,25,
   28,32,35,38,41,44,46,47,47,48,49,49,50,50,51,51,52,52,53,53,54,54,55,55,56,57,60,65,68,71,71
  ],sill:[[1,82.85540540540542],[2,98],[1,102],[4,103],[24,100.14540540540541],[4,103],[28,102],[23,100.14540540540541],[7,102],[1,97]]},
 {height:160,roof:[
   61,61,61,61,61,61,61,61,61,60,60,60,60,60,60,60,60,60,60,60,60,59,59,59,59,59,44,29,14,11,11,11,
   11,11,11,11,11,11,11,11,11,11,11,11,11,11,10,10,10,10,10,10,10,10,10,10,14,18,22,26,30,34,38,42,
   45,51,54,57,57,57,58,58,58,59,59,59,60,60,60,60,61,61,61,62,62,62,63,63,63,66,68,72,74,77,77
  ],sill:[[1,103],[1,117],[34,114.76254681647941],[23,116],[32,114.76254681647941],[4,115]]},
]
function demoShape(i){
 const {height,roof,sill}=demoScans[i]
 const lower=sill.flatMap(([count,y])=>Array(count).fill(y))
 const profile=roof.map((y,j)=>({x:(j+1)/96,t:y/height,d:lower[j]/height}))
 return {profile,aspect:height/300,weak:false}
}

export function example(i){
 const h=i?534:444,c=canvas(1000,h),g=c.getContext('2d'),random=seeded(254+i),ink='#1d1720'
 g.fillStyle='#fffcf0';g.fillRect(0,0,1000,h);g.lineJoin=g.lineCap='round'
 const body=i?'#1264ef':'#f52821',gold='#ffcd02'
 function fill(p,color,weight=10){
  const path=new Path2D(p)
  g.fillStyle=color;g.fill(path);g.save();g.clip(path)
  for(let n=0;n<4450;n++){
   const x=random()*1160-90,y=random()*(h+100)-30
   g.beginPath();g.moveTo(x,y);g.lineTo(x+random()*77+20,y-12-random()*50);g.lineWidth=random()*5+1
   g.strokeStyle=random()<.65?'#fffeeb46':'#27182c30';g.stroke()
  }
  g.restore();g.strokeStyle=ink;g.lineWidth=weight;g.stroke(path)
  for(let j=0;j<3;j++){g.save();g.translate(random()*14-7,random()*14-7);g.strokeStyle='#151026bb';g.lineWidth=3;g.stroke(path);g.restore()}
 }
 if(i){
  fill('M14 211 L280 203 312 44 578 40 698 195 921 217 978 268 982 380 36 386Z',body)
  fill('M334 68L447 65 442 185 315 189Z M472 65L565 67 651 185 466 187Z','#72c7ff')
  fill('M439 196 L467 248 542 248 483 293 514 362 441 323 381 368 402 294 349 259 417 249 Z',gold)
  fill('M697 244 L916 256 938 275 704 269Z','#a0eaff',6)
  fill('M30 228 L229 224 220 243 28 249Z','#bfecff',5)
 }else{
  fill('M19 219L72 144 205 138 342 28 603 35 724 161 923 195 984 262 964 335 43 340 Z',body)
  fill('M242 154 L352 53 425 55 407 154 Z M449 53 L585 55 685 160 436 154Z','#62bcf7')
  fill('M612 114L464 230 598 208 310 344 419 268 328 277 Z',gold)
  fill('M45 169 L27 82 69 85 109 155Z',body)
  fill('M14 55L178 62 147 91 19 89Z',body)
  fill('M667 195L859 223 879 242 665 218Z','#ffde28',5)
 }
 const ws=(i?[[211,367,151],[790,367,151]]:[[211,321,114],[790,321,111]]).map(([x,y,r])=>({x:x/1000,y:y/h,r:r/1000}))
 for(const {x,y,r} of ws){
  const cx=x*1000,cy=y*h,rad=r*1000
  for(const [k,col] of [[1,'#191826'],[.7,'#fcf9e9'],[.55,'#48495e'],[.26,gold]]){
   g.beginPath();for(let j=0;j<=60;j++){const t=tau*j/60,d=rad*k*(.95+random()*.07);g.lineTo(cx+Math.cos(t)*d,cy+Math.sin(t)*d)}
   g.closePath();g.fillStyle=col;g.fill();g.strokeStyle=ink;g.lineWidth=6;g.stroke()
  }
  for(let j=0;j<7;j++){
   const a=j*tau/7;g.fillStyle='#fffae5';g.beginPath();g.arc(cx+rad*.4*Math.cos(a),cy+rad*.4*Math.sin(a),rad*.066,0,tau);g.fill()
  }
 }
 const info=demoShape(i)
 return {...info,bodyImage:bodyImage(c,info.profile,ws),name:i?'Комета':'Молния',demo:i+1,image:c,wheels:ws,color:body}
}
