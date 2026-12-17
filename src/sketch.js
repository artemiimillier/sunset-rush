// Store strokes instead of full-resolution snapshots, including wheel stamps,
// so that erasing and clearing can also be undone on a phone.
export function sketch(panel,index,done) {
  const colors = [
    ['#161529','Чёрный'], ['#ee2158','Розовый'], ['#ff6320','Оранжевый'],
    ['#ffb400','Жёлтый'], ['#00ac72','Зелёный'], ['#08badb','Бирюзовый'],
    ['#2456ef','Синий'], ['#8639df','Фиолетовый']
  ]
  panel(`<style>
    #modal.sketch{width:min(740px,96vw)}
    .sketch-box{--accent:${index?'#51eeff':'#ff437a'};color:white}
    .sketch-box h2{margin:0 36px 6px 0;font-size:clamp(18px,3vw,26px)}
    .sketch-box p{font-size:14px;color:#c9c5e1;line-height:1.35;margin:5px 0 12px}
    .sketch-box canvas{position:static;display:block;width:100%;height:auto;aspect-ratio:1120/550;touch-action:none;cursor:crosshair;user-select:none;border-radius:12px;background:white}
    .sketch-box .pens,.sketch-box .actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:12px 0}
    .sketch-box .swatch{flex:none;padding:0;min-width:0;width:29px;height:29px;min-height:0;border:1px solid #ffffff50;border-radius:50%;background:var(--pen);cursor:pointer}
    .sketch-box .swatch[aria-pressed=true]{outline:2px solid white;outline-offset:2px}
    .sketch-box label{display:flex;align-items:center;gap:7px;flex:1;min-width:112px;font-size:13px;margin:0 0 0 5px}
    .sketch-box input{width:100%;min-width:55px;accent-color:var(--accent);padding:0}
    .sketch-box .chip{flex:1;width:auto;white-space:nowrap;justify-content:center;min-height:36px;font-size:13px;padding:7px 10px}
    .sketch-box .chip[aria-pressed=true]{border-color:var(--accent);color:var(--accent)}
    .sketch-box button:disabled{opacity:.42;cursor:default}
    .sketch-box .go{width:100%;margin:0}
    @media(max-width:540px){.sketch-box .swatch{width:25px;height:25px}.sketch-box .actions{display:grid;grid-template-columns:1fr 1fr}.sketch-box label{min-width:100%;margin:3px 0}}
    @media(max-height:650px) and (min-width:541px){.sketch-box canvas{width:min(100%,93vh);margin:auto}.sketch-box .pens,.sketch-box .actions{margin:7px 0}}
  </style><section class="sketch-box">
    <h2>Рисунок №${index+1}</h2>
    <p>Нарисуй машину сбоку, носом вправо. Колёса можно добавить кнопкой.</p>
    <canvas width="1120" height="550" aria-label="Холст для рисования машины"></canvas>
    <div class="pens">${colors.map(([color,name])=>`<button type="button" class="swatch" aria-label="${name}" title="${name}" style="--pen:${color}"></button>`).join('')}
      <label>Кисть<input type="range" min="5" max="90" value="21" aria-label="Толщина кисти"></label>
    </div>
    <div class="actions">
      <button type="button" class="chip" data-tool="wheel">◯ Круглые</button>
      <button type="button" class="chip" data-tool="square">□ Квадратные</button>
      <button type="button" class="chip" data-tool="erase">Ластик</button>
      <button type="button" class="chip" data-tool="undo">↶ Отменить</button>
      <button type="button" class="chip" data-tool="clear">Очистить</button>
    </div>
    <button type="button" class="go" data-tool="save">Собрать в 3D</button>
  </section>`,'sketch')
  const box = document.querySelector('#content .sketch-box')
  const c = box.querySelector('canvas'), ctx = c.getContext('2d',{alpha:false})
  const tool = id => box.querySelector(`[data-tool="${id}"]`)
  const swatches = [...box.querySelectorAll('.swatch')]
  const thickness = box.querySelector('input')
  const history = []
  let pen=index?6:1, erasing=false, pointer=null, stroke=null
  const controls = () => {
    swatches.forEach((s,i)=>s.setAttribute('aria-pressed',String(i===pen && !erasing)))
    tool('erase').setAttribute('aria-pressed',String(erasing))
    tool('undo').disabled=!history.length
    const lastClear=history.findLastIndex(a=>a.kind==='clear')
    const visible=history.slice(lastClear+1)
    tool('clear').disabled=!visible.length
    tool('save').disabled=!visible.some(a=>a.kind==='draw' && a.color!=='#fff')
  }
  const clear=()=>{ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height)}
  const disk=(x,y,r,color)=>{
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill()
  }
  const stamp=(square)=>{
    for (const x of [241,879]) {
      for (const [radius,color] of [[112,'#161529'],[74,'#fbfcff'],[58,'#292942'],[23,'#f9b424']]) {
        if(square&&radius===112){ctx.fillStyle=color;ctx.fillRect(x-radius,412-radius,2*radius,2*radius)}
        else disk(x,412,radius,color)
      }
      for (let j=0;j<6;j++) disk(x+42*Math.cos(j*Math.PI/3),412+42*Math.sin(j*Math.PI/3),6,'#fff')
    }
  }
  function draw(op) {
    if(op.kind==='clear') return clear()
    if(op.kind==='wheel') return stamp(op.square)
    const [[x,y],...rest]=op.path
    disk(x,y,op.size/2,op.color)
    ctx.lineJoin=ctx.lineCap='round'
    ctx.lineWidth=op.size;ctx.strokeStyle=op.color
    ctx.beginPath();ctx.moveTo(x,y)
    for (const [px,py] of rest) ctx.lineTo(px,py)
    ctx.stroke()
  }
  function record(op){history.push(op);draw(op);controls()}
  const pos=e=>{
    const b=c.getBoundingClientRect()
    return [(e.clientX-b.left)*c.width/b.width,(e.clientY-b.top)*c.height/b.height]
  }
  c.onpointerdown=e=>{
    if(pointer!==null || e.button!==0) return
    pointer=e.pointerId
    c.setPointerCapture(pointer)
    const size=+thickness.value
    stroke={kind:'draw',color:erasing?'#fff':colors[pen][0],size:erasing?Math.max(size,52):size,path:[pos(e)]}
    record(stroke)
  }
  c.onpointermove=e=>{
    if(e.pointerId!==pointer) return
    ctx.beginPath();ctx.moveTo(...stroke.path.at(-1))
    const samples=e.getCoalescedEvents?.()
    for(const ev of samples?.length?samples:[e]){
      const xy=pos(ev)
      stroke.path.push(xy);ctx.lineTo(...xy)
    }
    ctx.stroke()
  }
  c.onlostpointercapture=c.onpointerup=c.onpointercancel=e=>{
    if (e.pointerId===pointer) { pointer=null;stroke=null }
  }
  swatches.forEach((s,i)=>s.onclick=()=>{pen=i;erasing=false;controls()})
  tool('erase').onclick=()=>{erasing=!erasing;controls()}
  for(const name of ['wheel','square'])tool(name).onclick=()=>{
    record({kind:'wheel',square:name==='square'})
    clear();redraw()
  }
  tool('clear').onclick=()=>record({kind:'clear'})
  function redraw(){
    const last=history.findLastIndex(a=>a.kind==='wheel')
    history.forEach((op,i)=>{if(op.kind!=='wheel'||i===last)draw(op)})
  }
  tool('undo').onclick=()=>{history.pop();clear();redraw();controls()}
  tool('save').onclick=()=>{
    const active=history.slice(history.findLastIndex(a=>a.kind==='clear')+1)
    const stamp=active.findLastIndex(op=>op.kind==='wheel')
    if(stamp>=0 && !active.slice(stamp+1).some(op=>op.color==='#fff')){
      c.wheelStamp=[241,879].map(x=>({x,y:412,r:112,shape:active[stamp].square?'square':'circle'}))
    }
    done(c)
  }
  clear();controls()
}
