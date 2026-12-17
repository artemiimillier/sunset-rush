import {RaceSound} from './sound.js'
import {openEditor,example,clamp,outline,bodyImage,makeSheet} from './draw.js'
import {sketch} from './sketch.js'
import * as standard from './view.js'
import * as lite from './lite.js'
import * as physics from './physics.js'
const {spec,simulate,FINISH,track,compareSplits}=physics
const sections=track?.sections??[{start:0,end:FINISH,name:'Гребень'}]

function factoryCar(i){
 const c=example(i)
 return {...c,sheet:makeSheet(c.image),source:c.image,box:{x:0,y:0,w:c.image.width,h:c.image.height}}
}
const $=s=>document.querySelector(s), id=s=>document.getElementById(s)
const show=(s,visible=true)=>id(s).hidden=!visible
const icon=s=>'<svg aria-hidden="true"><use href="#i-'+s+'"/></svg>'
let graphics=standard
const sound=new RaceSound(), modal=$('dialog'), cars=[factoryCar(0),factoryCar(1)]
let muted=false, selected=0, playing=false, paused=false, race, view, time=0, camera=0, slow=null, mode="garage", ready=false, movieTime=0
const mute=()=>{
  sound.unlock();muted=!muted;sound.mute(muted)
  id('sound').innerHTML=icon(muted?'mute':'volume')
  id('sound').title=(muted?'Включить':'Выключить')+' звук (M)'
  id('sound').setAttribute('aria-label',id('sound').title.slice(0,-4))
}
id('sound').onclick=mute
let toastTimer
function say(msg){id('toast').textContent=msg;show('toast');clearTimeout(toastTimer);toastTimer=setTimeout(()=>show('toast',false),2700)}
id('full').onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{say('Полный экран недоступен в этом браузере')}
}
if(!document.fullscreenEnabled)show('full',false)
document.addEventListener('fullscreenchange',()=>{
 let full=!!document.fullscreenElement
 id('full').innerHTML=icon(full?'collapse':'expand')
 id('full').title=full?'Свернуть (F)':'На весь экран (F)'
 id('full').setAttribute('aria-label',id('full').title.slice(0,-4))
})
function panel(html,kind=''){
  modal.className=kind;id('content').innerHTML=html
  if(!modal.open)modal.showModal()
  modal.scrollTop=0
}
$('.close').onclick=()=>modal.close()
modal.addEventListener('click',e=>{if(e.target===modal){const b=modal.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)modal.close()}})
modal.addEventListener('close',()=>{id('content').replaceChildren();if(paused&&playing)pause(false)})

const num=(v,n=1)=>v.toFixed(n).replace('.',',')
const labels=['Кино','За первой','За второй','Панорама']
function help(physics){
 const body=physics?
 '<h2>Что решает заезд</h2><p><b>Кузов.</b> Игра измеряет высоту и площадь профиля, оценивает массу и её распределение. Высокая машина сильнее сопротивляется воздуху. Общая длина каждой машины принята за 4,2 м.</p><p><b>Колёса.</b> При одинаковом крутящем моменте маленькое колесо сильнее толкает машину, но раньше достигает предела оборотов. Квадратные колёса переваливаются через углы и раскачивают машину.</p><p><b>Трамплины.</b> Передняя и задняя оси работают отдельно. В воздухе пропадает тяга. Наклон машины при приземлении зависит от того, как она оторвалась от дороги.</p><p class="hint">Оба двигателя по 96 кВт. Параметры условные, одинаковые рисунки с одинаковыми настройками дают ничью. Попробуй изменить радиус обоих колёс у «Молнии».</p>':
 '<h2>Как играть</h2><p><b>1. Выбери машины.</b> Нажми «Старт», чтобы сразу посмотреть заезд. Или загрузи по одному рисунку на светлом листе для каждой машины. Можно рисовать прямо здесь.</p><p><b>2. Проверь колёса.</b> Машина смотрит вправо. Подвинь метки на центры колёс. Выбери форму и размер каждого. Нажми на карточку, чтобы поменять параметры.</p><p><b>3. Смотри гонку.</b> Машины едут сами. После финиша посмотри главный момент в замедленной съёмке. Нажми «Реванш», чтобы изменить одну машину и сравнить время по участкам.</p><p class="hint">Пробел - пауза или старт. C - камера. F - полный экран. M - звук. В гараже потяни за сцену, чтобы повернуть её.</p><p class="hint">Рисунки остаются в браузере до закрытия страницы.</p>'
 const install=!physics&&/^https?:$/.test(location.protocol)?'<p class="hint">Android - «Установить приложение». iPhone - «Поделиться» → «На экран Домой».</p>':''
 panel(body+install+'<button class="go" id="ok">Понятно</button>')
 id('ok').onclick=()=>modal.close()
}
id('help').onclick=()=>help(false);id('explain').onclick=()=>help(true)
const file=id('file'),snapshot=id('snapshot')
let challenge=null,comparison=null
const locked=i=>!!challenge&&challenge.lane!==i
function choose(i){
 if(locked(i))return
 selected=i
 const open=input=>{input.value='';input.click()}
 if(modal.open||!(navigator.maxTouchPoints>0||matchMedia('(any-pointer: coarse)').matches))return open(file)
 panel('<h2>Фото рисунка</h2><p>Сними машину сбоку на светлой бумаге. Помести в кадр оба колеса.</p><button class="go" id="take-photo">Снять рисунок</button><button class="secondary" id="gallery">Выбрать из галереи</button><p class="hint">Фото остаётся на устройстве до закрытия игры.</p>')
 id('take-photo').onclick=()=>open(snapshot)
 id('gallery').onclick=()=>open(file)
}
function drawSlot(i){
 const data=cars[i],el=id('slot'+i),p=spec(data)
 el.classList.toggle('locked',locked(i))
 const square=data.wheels.every(w=>w.contour?.length===4)
 const stats=Math.round(p.mass)+' кг · '+num(p.height)+' м'
 const wheelStats=p.radii.map((r,j)=>(data.wheels[j].contour?'□ ':'◯ ')+Math.round(r*100)).join(' / ')+' см'
 el.innerHTML='<button class="slot-top" id="car'+i+'"><div class="thumb"><img alt=""></div><div class="identity"><small>Машина 0'+(i+1)+'</small><strong></strong><span>'+stats+'</span><span class="wheel-info">'+wheelStats+'</span></div>'+icon('pen')+'</button><div class="slot-actions"><button class="photo">'+icon('cam')+'<span>Загрузить</span>Фото</button><button class="draw">'+icon('pen')+'Нарисовать</button></div><button class="switch-wheels">'+(square?'◯ Круглые колёса':'□ Квадратные колёса')+'</button>'
 const b=id('car'+i)
 b.setAttribute('aria-label','Настроить машину '+data.name)
 b.querySelector('strong').textContent=data.name
 b.querySelector('img').src=data.image.toDataURL('image/webp',.86)
 if(locked(i)){
   b.disabled=true;b.setAttribute('aria-label','Соперник '+data.name)
   el.querySelector('.slot-actions').textContent='Соперник без изменений'
   const cancel=el.querySelector('.switch-wheels')
   cancel.textContent='Отменить реванш'
   cancel.onclick=()=>{
    const lane=challenge.lane
    cars[lane]=challenge.before;view.change(lane)
    challenge=null;updateGarage()
   }
   return
 }
 b.onclick=()=>edit(i,null)
 el.querySelector('.switch-wheels').onclick=()=>{
   const wheels=data.wheels.map(w=>({...w,contour:outline(square?'circle':'square')}))
   cars[i]={...data,wheels,bodyImage:bodyImage(data.image,data.profile,wheels)}
   drawSlot(i);view.change(i);view.reset();movieTime=0
 }
 el.querySelector('.photo').onclick=()=>choose(i)
 el.querySelector('.draw').onclick=()=>{
  sketch(panel,i,c=>edit(i,c))
  if(graphics===lite)$('[data-tool="save"]').textContent='Собрать машину'
 }
}
// Losing the editor's separate GPU context must never clear the form.
let previewLost=false,previewEvents
modal.addEventListener('close',()=>previewEvents?.abort())
function preview(host,data,i){
 previewEvents?.abort()
 const flat=()=>{
  host.querySelector('#model')?.remove()
  lite.preview(host,data,i)
  id('spin').textContent='Проверь, как выглядит машина в гонке.'
 }
 if(graphics===lite||previewLost)return flat()
 try{
  standard.preview(host,data,i)
  const model=host.querySelector('#model'),gl=model.getContext('webgl2')
  if(gl&&!gl.isContextLost()){
   previewEvents=new AbortController()
   model.addEventListener('webglcontextlost',()=>{
    if(!gl.isContextLost())return
    previewLost=true
    if(model.isConnected&&model.parentNode===host)flat()
   },{once:true,signal:previewEvents.signal})
   return
  }
 }catch(error){console.warn('Отключён 3D-просмотр',error)}
 previewLost=true
 flat()
}
function edit(i,source){
 openEditor({source,index:i,panel,icon,preview,prev:source?null:cars[i],replace:()=>choose(i),save:data=>{
   cars[i]=data?{...data,sheet:makeSheet(data.image)}:factoryCar(i);view.change(i);view.reset();movieTime=0
   drawSlot(i);sound.hit('select');modal.close()
 }})
 const button=id('toggle3D')
 const label=()=>{if((graphics===lite||previewLost)&&!id('model'))button.textContent='Вид'}
 button.addEventListener('click',label)
 label()
}
const tooLarge=(w,h)=>w*h>70_000_000
// Check dimensions before the browser allocates a decoded bitmap. Jump over
// JPEG metadata by length, so even long EXIF/ICC segments are not decoded.
async function imageSize(file){
 let base=0
 const read=async n=>new DataView(await file.slice(n,n+65536).arrayBuffer())
 let bytes=await read(0)
 if(bytes.byteLength<24)return null
 if(bytes.getUint32(0)===0x89504e47&&bytes.getUint32(4)===0x0d0a1a0a){
  if(bytes.getUint32(12)!==0x49484452)throw Error('PNG')
  return [bytes.getUint32(16),bytes.getUint32(20)]
 }
 if(bytes.getUint16(0)===0x424d){ // BMP, including OS/2 and top-down DIBs
  const dib=bytes.getUint32(14,true)
  if(dib===12)return [bytes.getUint16(18,true),bytes.getUint16(20,true)]
  if(dib>=40)return [bytes.getInt32(18,true),Math.abs(bytes.getInt32(22,true))]
 }
 const tagAt=i=>String.fromCharCode(...new Uint8Array(bytes.buffer,i,4))
 if(tagAt(0)==='RIFF'&&tagAt(8)==='WEBP'){
  for(let pos=12,count=0;pos+13<=file.size&&count++<4096;){
   if(pos-base+18>bytes.byteLength){base=pos;bytes=await read(pos)}
   const i=pos-base,tag=tagAt(i),len=bytes.getUint32(i+4,true)
   if(tag==='VP8X'){
    const u24=j=>bytes.getUint16(j,true)+65536*bytes.getUint8(j+2)
    return [1+u24(i+12),1+u24(i+15)]
   }
   if(tag==='VP8L'&&bytes.getUint8(i+8)===0x2f){
    const bits=bytes.getUint32(i+9,true)
    return [1+(bits&16383),1+((bits>>>14)&16383)]
   }
   if(tag==='VP8 ')return [bytes.getUint16(i+14,true)&16383,bytes.getUint16(i+16,true)&16383]
   pos+=8+len+(len&1)
  }
  return null
 }
 if(tagAt(4)==='ftyp'){
  // HEIF and AVIF may describe thumbnails, tiles, auxiliary and primary images.
  // Read only box headers, skip media bytes, and retain the largest valid ispe.
  let largest=null,count=0
  async function boxes(pos,end,depth){
   while(pos+8<=end&&count++<4096){
    if(pos-base+28>bytes.byteLength){base=pos;bytes=await read(pos)}
    const i=pos-base,tag=tagAt(i+4),size=bytes.getUint32(i)
    const head=size===1?16:8
    if(pos+head>end)return
    if(size===1&&bytes.getUint32(i+8)!==0)return
    const length=size===1?bytes.getUint32(i+12):size||end-pos
    if(length<head||pos+length>end)return
    if(tag==='ispe'&&length===head+12&&bytes.getUint32(i+head)===0){
     const w=bytes.getUint32(i+head+4),h=bytes.getUint32(i+head+8)
     if(w&&h&&(!largest||w*h>largest[0]*largest[1]))largest=[w,h]
    }else if(depth<6&&['meta','iprp','ipco','moov','trak'].includes(tag)){
     await boxes(pos+head+(tag==='meta'?4:0),pos+length,depth+1)
    }
    pos+=length
   }
  }
  await boxes(0,file.size,0)
  return largest
 }
 if(bytes.getUint16(0)!==0xffd8)return null
 let pos=2,turned=false
 for(let count=0;pos+9<=file.size&&count<4096;count++){
  if(pos-base+9>bytes.byteLength){base=pos;bytes=await read(base)}
  const i=pos-base,tag=bytes.getUint8(i+1)
  if(bytes.getUint8(i)!==0xff||tag===0xda||tag===0xd9)break
  if(tag===0xff){pos++;continue}
  if(tag===1||tag>=0xd0&&tag<=0xd7){pos+=2;continue}
  const length=bytes.getUint16(i+2)
  if(length<2)break
  // JPEG stores sensor dimensions before its EXIF display rotation.
  if(tag===0xe1&&length>=24&&i+10<=bytes.byteLength&&tagAt(i+4)==='Exif'){
   const tiff=new DataView(await file.slice(pos+10,pos+2+length).arrayBuffer())
   if(tiff.byteLength>=8){
    const le=tiff.getUint16(0)===0x4949,offset=tiff.getUint32(4,le)
    if(offset+2<=tiff.byteLength){
     const n=tiff.getUint16(offset,le)
     for(let j=offset+2;j+12<=Math.min(offset+2+n*12,tiff.byteLength);j+=12){
      if(tiff.getUint16(j,le)===0x112){
       const orientation=tiff.getUint16(j+8,le)
       turned=orientation>=5&&orientation<=8
       break
      }
     }
    }
   }
  }
  if(tag>=0xc0&&tag<=0xcf&&![0xc4,0xc8,0xcc].includes(tag)){
   const w=bytes.getUint16(i+7),h=bytes.getUint16(i+5)
   return turned?[h,w]:[w,h]
  }
  pos+=2+length
 }
 throw Error('JPEG')
}
async function loadFile(f,i){
 if(!f||!ready||mode!=='garage'||locked(i))return
 const error=m=>{if(modal.open)modal.close();say(m)}
 if(f.size>40*1024*1024)return error('Выбери фото размером до 40 МБ.')
 if(!/^image\/(png|jpeg|webp|bmp|avif|heic|heif)$/i.test(f.type))return error('Выбери фото или рисунок в формате JPG, PNG или WebP.')
 let url,bitmap
 try{
   const size=await imageSize(f)
   if(size&&tooLarge(...size))return error('Фото больше 70 Мп. Выбери снимок поменьше.')
   if(mode!=='garage'||locked(i))return
   // Specify one dimension only so EXIF rotation never stretches a portrait.
   if(size&&Math.max(...size)>2000&&typeof createImageBitmap==='function'){
    const axis=size[0]>=size[1]?'resizeWidth':'resizeHeight'
    const target=Math.min(2000,Math.ceil(Math.sqrt(8_000_000*Math.min(...size)/Math.max(...size))))
    try{bitmap=await createImageBitmap(f,{[axis]:target,resizeQuality:'high',imageOrientation:'from-image'})}
    catch{/* Some mobile codecs are available only on HTMLImageElement. */}
   }
   const img=bitmap||new Image()
   if(!bitmap){url=URL.createObjectURL(f);img.src=url;await img.decode()}
   if(mode!=='garage'||locked(i))return
   if(Math.min(img.width,img.height)<30||tooLarge(img.width,img.height))throw Error('size')
   const k=Math.min(1,2000/Math.max(img.width,img.height)), c=document.createElement('canvas')
   c.width=Math.round(img.width*k);c.height=Math.round(img.height*k)
   const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height)
   edit(i,c)
 }catch(e){error('Не удалось прочитать фото. Попробуй JPG или PNG.')}
 finally{bitmap?.close();if(url)URL.revokeObjectURL(url)}
}
for(const input of [file,snapshot])input.onchange=()=>{
 const chosen=input.files[0]
 input.value=''
 loadFile(chosen,selected)
}
for(let i=0;i<2;i++){
 drawSlot(i)
 const box=id('slot'+i)
 for(const evt of ['dragenter','dragover','dragleave','drop'])box.addEventListener(evt,e=>{
  e.preventDefault();box.classList.toggle('drag',evt==='dragover'||evt==='dragenter')
  if(evt==='drop')loadFile(e.dataTransfer.files[0],i)
 })
}
document.addEventListener('paste',e=>{if(!playing&&!modal.open&&e.clipboardData?.files.length)loadFile(e.clipboardData.files[0],challenge?.lane??(!cars[0].demo&&cars[1].demo?1:0))})
function screen(next){
 mode=next;playing=next==='race';paused=false
 if(modal.open)modal.close()
 document.body.classList.toggle('racing',next!=='garage')
 show('garage',next==='garage');show('stage',playing);show('results',next==='results');show('help',next==='garage')
 for(const k of ['pause','camera','exit'])show(k,playing)
 show('toast',false)
}
function updateGarage(){
 id('go-label').textContent=challenge?'Реванш':'Старт'
 drawSlot(0);drawSlot(1)
}
function garage(){sound.stop();screen('garage');view.reset();slow=null;movieTime=0;updateGarage()}
function pickRematch(){
 panel('<h2>Чей рисунок поменяем?</h2><p>Замени фото или поправь колёса. Соперник и трасса останутся прежними.</p><div id="pick-racer"></div>')
 for(const [lane,car] of cars.entries()){
  const b=document.createElement('button')
  b.className=lane?'blue':'red'
  b.dataset.lane=lane
  b.innerHTML='<img alt=""><strong></strong>'+icon('pen')
  b.querySelector('img').src=id('car'+lane).querySelector('img').src
  b.querySelector('strong').textContent=car.name
  b.onclick=()=>{
   challenge={lane,before:car}
   garage()
  }
  id('pick-racer').append(b)
 }
}
function showComparison(){
 const box=id('deltas')
 box.replaceChildren()
 box.hidden=!comparison
 if(!comparison)return
 const {lane,values}=comparison
 const caption=document.createElement('div')
 caption.textContent=cars[lane].name+' · к прошлому заезду, с'
 box.append(caption)
 const short={water:'Брод',mud:'Грязь',bridge:'Мост',train:'Поезд',paper:'Бумага'}
 sections.forEach((section,j)=>{
  const change=values[j],col=document.createElement('span'),value=document.createElement('b')
  const delta=Number.isFinite(change)?Math.round(change*1000):null
  col.textContent=short[section.id]||section.name
  value.className=delta<0?'gain':delta>0?'loss':''
  value.textContent=delta===null?'-':(delta>0?'+':delta<0?'−':'')+num(Math.abs(delta)/1000,3)
  col.append(value);box.append(col)
 })
}
function pause(value){
 if(!playing)return
 if(!value&&paused&&!slow)startedAt=performance.now()-time*1000
 paused=value;sound.pause(value)
 if(!value){if(modal.open)modal.close();return}
 panel('<h2>Пауза</h2><button class="go" id="resume">Продолжить</button><div class="row"><button id="restart" class="secondary">Заново</button><button id="leave" class="secondary">В гараж</button></div>')
 id('resume').onclick=()=>pause(false);id('restart').onclick=()=>start(true);id('leave').onclick=garage
}
function changeCamera(next){
 camera=next%labels.length
 $('#camera span').textContent=labels[camera]
 id('camera').title='Камера «'+labels[camera]+'» (C)'
}
const drivers=[0,1].map(i=>{
 const e=id('live'+i);e.innerHTML='<small></small><b></b> <span>км/ч</span><em></em>'
 return {title:e.querySelector('small'),speed:e.querySelector('b'),info:e.querySelector('em'),dot:document.querySelectorAll('#rail i')[i]}
})
let previous,win,draw,startedAt,slowTime
id('distance').textContent=FINISH+' М'
for(const section of sections.slice(0,-1)){
 const mark=document.createElement('span')
 mark.style.left=section.end/FINISH*100+'%'
 id('rail').append(mark)
}
// Display the last *common* timing line. Before both have crossed a line,
// the only observable lead is in metres, never a guess about arrival time.
function gapAt(st,t){
 let idx=-1
 if(!slow&&race.splits)for(let j=0;j<sections.length;j++){
  if(Math.max(race.splits[0][j],race.splits[1][j])<=t)idx=j
 }
 if(idx>=0){
  const gap=race.splits[1][idx]-race.splits[0][idx]
  return {lane:gap===0?-1:gap>0?0:1,text:'Отсечка '+(idx+1)+' · '+(gap===0?'вровень':num(Math.abs(gap),3)+' с')}
 }
 const gap=st[0].x-st[1].x
 return {lane:Math.abs(gap)<.05?-1:gap>0?0:1,text:Math.abs(gap)<.05?'Вровень':'Отрыв '+num(Math.abs(gap))+' м'}
}
const eventLabels={
 water:'Брод',mud:'Грязь',rib:'Зацеп за планку',corner:'На углу колеса',
 bridge:'Мост-качели',jump:'Прыжок',land:'Приземление',train:'На крыше поезда',
 fall:'Падение',paper:'Удар в полотно',tear:'Прорыв',finish:'Финиш'
}
function bestMoment(){
 const h=race.highlight
 if(h&&h.end>h.start)return {...h,i:h.lane,from:h.start,to:h.end}
 if(race.events)return null
 // Compatibility with a short course that only records the motion.

 let best=null,from=[null,null]
 for(let j=0;j<=Math.ceil(race.duration*60);j++){
   const t=j/60,st=race.states(t)
   for(let i=0;i<2;i++){
     if(st[i].air){if(!from[i])from[i]={x:st[i].x,t};continue}
     if(!from[i])continue
     const d=st[i].x-from[i].x
     if(d>(best?.d??1))best={d,i,from:from[i].t-.53,to:t+.65}
     from[i]=null
   }
 }
 return best
}
function start(replay=false,moment=false){
 if(!ready)return
 startedAt=performance.now()
 document.activeElement?.blur()
 if(!replay){
  const before=race
  race=simulate(cars)
  comparison=challenge&&before?.splits&&race.splits&&compareSplits
    ?{lane:challenge.lane,values:compareSplits(race,before)[challenge.lane]}:null
  challenge=null
 }
 win=race.times[1]<race.times[0]?1:0
 draw=race.times[0]===race.times[1]
 slow=moment?slowTime:null
 time=slow?Math.max(0,slow.from):0;previous=null
 screen('race');changeCamera(0)
 for(let i=0;i<2;i++)drivers[i].title.textContent=cars[i].name
 sound.start()
 renderRace()
 last=performance.now()
}
function finish(){
 sound.stop();if(!slow&&Number.isFinite(race.times[win]))sound.hit('win')
 screen('results');movieTime=0;slowTime=bestMoment()
 showComparison()
 const none=!Number.isFinite(race.times[win])
 id('winnerCap').textContent=none?'Обе машины сошли':draw?'Финиш вровень':'Победитель'
 id('winner').textContent=none?'Без победителя':draw?'Ничья':cars[win].name
 show('againSlow',!!slowTime)
 id('againSlow').title=eventLabels[slowTime?.type]||'Главный момент заезда'
 id('places').replaceChildren()
 for(const i of [win,1-win]){
   const row=document.createElement('div'),r=race.stats[i]
   row.className='score '+(i?'blue':'red')
   row.innerHTML='<b></b><span>'+Math.round(r.maxSpeed*3.6)+' км/ч</span><span>Прыжок '+num(r.jump)+' м</span><strong>'+(Number.isFinite(r.time)?num(r.time,3)+' с':'Сход')+'</strong>'
   row.querySelector('b').textContent=(draw||!Number.isFinite(r.time)?'':(i===win?'1. ':'2. '))+cars[i].name
   id('places').appendChild(row)
 }
 id('margin').textContent=none?'Лимит 60 с':draw?'Одинаковое время':Number.isFinite(race.times[1-win])?'Отрыв '+num(Math.abs(race.times[1]-race.times[0]),3)+' с':'Единственный финиш'
 resultView()
}
function resultView(){
 if(draw)view.displayRace(race.duration,race.states(race.duration),3,race,-1)
 else view.finishShot(win,movieTime)
}
const stamp=t=>String(Math.floor(t/60)).padStart(2,'0')+':'+(t%60).toFixed(2).padStart(5,'0')
function renderRace(){
 const t=Math.max(0,time),st=race.states(t),lead=Math.max(...st.map(s=>s.x))
 view.displayRace(time,st,camera,race,slow?.i??-1)
 sound.tick(time,st[0].v/38,st[1].v/38,st[0].air,st[1].air,st,race,slow,previous)
 const j=sections.findIndex(s=>lead<s.end)
 const phase=j<0?'Финиш':(sections.length>1?(j+1)+' / '+sections.length+' · ':'')+sections[j].name
 const gap=gapAt(st,t)
 id('gap').textContent=gap.text
 id('gap').className=gap.lane<0?'':gap.lane?'blue':'red'
 id('timer').textContent=stamp(Math.min(t,race.duration))
 id('section').textContent=slow?'Повтор ×0,35':phase
 id('count').textContent=!slow&&t<.45?'СТАРТ':''
 let note=slow?cars[slow.i].name+(t<slow.t?'':' · '+(eventLabels[slow.type]||'Главный момент')):''
 for(let i=0;i<2;i++){
   const s=st[i],ui=drivers[i],done=t>=race.times[i]
   ui.dot.style.left=clamp(s.x/FINISH)*100+'%'
   ui.speed.textContent=Math.max(0,Math.round(s.v*3.6))
   ui.info.textContent=done?'Финиш  '+num(race.times[i],3)+' с':Math.max(0,Math.floor(s.x))+' м'+(s.air?' · Полёт':s.support==='train'?' · На поезде':s.support==='lower'?' · Внизу':s.wet>.4?' · В воде':'')
   if(!race.events&&previous&&previous[i].air!==s.air)sound.hit(s.air?'jump':'land',i?.52:-.52)
 }
 if(!slow&&t>=race.times[win]&&t<race.times[win]+.95)note=draw?'Ничья':'Финиш • '+cars[win].name
 if(id('announcement').textContent!==note)id('announcement').textContent=note
 previous=st
}

id('start').onclick=()=>start()
id('pause').onclick=()=>pause(!paused)
id('exit').onclick=id('back').onclick=garage
id('rematch').onclick=pickRematch
id('again').onclick=()=>start(true)
id('againSlow').onclick=()=>start(true,true)
id('camera').onclick=()=>changeCamera(camera+1)
document.addEventListener('keydown',e=>{
 if(e.ctrlKey||e.altKey||e.metaKey||e.repeat||!ready)return
 if(e.code==='Space'&&e.target instanceof HTMLButtonElement)return
 if(modal.open){
   if(paused&&e.code==='Space'){e.preventDefault();pause(false)}
   return
 }
 if(e.code==='KeyM')mute()
 if(e.code==='KeyF')id('full').click()
 if(e.code==='KeyC'&&playing)changeCamera(camera+1)
 if(e.code==='Escape'&&mode!=='garage')garage()
 if(e.code==='Space'){
   e.preventDefault()
   if(playing)pause(!paused)
   else start(mode==='results')
 }
})
document.addEventListener('visibilitychange',()=>{
 if(document.hidden&&playing&&!paused)pause(true)
 last=performance.now()
})
let last=performance.now(),lag=0,frames=0
function step(now){
 try{advance(now)}
 catch(error){
  if(graphics!==standard||!view.renderer.getContext().isContextLost())throw error
  switchToLite(id('scene'))
 }
 requestAnimationFrame(step)
}
function advance(now){
 const dt=Math.max(0,Math.min(.2,(now-last)/1000))
 last=now
 if(!paused&&!modal.open&&!document.hidden){
   movieTime+=dt
   if(playing){
     time=slow?time+dt*.35:Math.max(time,(now-startedAt)/1000)
     if(time>=(slow?slow.to:Math.min(60,race.duration)))finish()
     else renderRace()
   }else if(mode==='garage')view.showGarage(movieTime)
   else if(!draw)resultView()
   if(++frames>7&&dt>.039)lag++
   if(frames>=45){if(lag>24)view.shrink();frames=lag=0}
 }
}
function initGraphics(){
 const canvas=id('scene')
 // Request the same context as the main renderer. Repeated getContext calls
 // on this element return that context, without allocating a second one.
 let gl
 try{
  gl=canvas.getContext('webgl2',{
   alpha:true,antialias:Math.min(innerWidth,innerHeight)>650,powerPreference:'high-performance'
  })
 }catch(error){console.warn('WebGL 2 недоступен',error)}
 if(gl&&!gl.isContextLost()){
  try{
   view=standard.createView(canvas,cars)
   canvas.addEventListener('webglcontextlost',()=>{
    if(gl.isContextLost())switchToLite(canvas)
   },{once:true})
   view.showGarage(0)
   if(!gl.isContextLost())return
  }catch(error){
   if(!gl.isContextLost()&&!/webgl|context/i.test(error.message))throw error
   console.warn('Не удалось создать контекст WebGL 2',error)
  }
 }
 switchToLite(canvas)
}
function switchToLite(canvas){
 if(graphics===lite||canvas!==id('scene'))return
 const previousView=view
 // A canvas previously bound to WebGL cannot be rebound to a 2D context.
 const fresh=canvas.cloneNode(false)
 fresh.removeAttribute('data-engine')
 fresh.setAttribute('aria-label','Ночная трасса в 2D')
 const next=lite.createView(fresh,cars)
 canvas.replaceWith(fresh)
 graphics=lite
 view=next
 $('.tag').textContent='ГОНКИ РИСУНКОВ · 2D'
 // Paint the current pose even on pause, without touching the simulation,
 // playback clock, music, or unsaved editor contents.
 if(playing)view.displayRace(time,race.states(time),camera,race,slow?.i??-1)
 else if(mode==='results')resultView()
 else view.showGarage(movieTime)
 try{previousView?.renderer.dispose()}catch(error){console.warn(error)}
}
function boot(){
 try{
   initGraphics()
   ready=true;show('load',false);id('start').disabled=false
   requestAnimationFrame(step)
 }catch(e){
   console.error(e)
   id('load').innerHTML='<b>Не удалось запустить игру</b><p>Попробуй открыть игру в другом браузере.</p><button class="secondary" id="retry">Повторить запуск</button>'
   id('retry').onclick=()=>location.reload()
 }
}
requestAnimationFrame(boot)
