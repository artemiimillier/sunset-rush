import * as T from 'three'
import {track,FINISH} from './physics.js'

const {water,mud,bridge,train,paper}=track
const smooth=(t,l,h)=>T.MathUtils.smootherstep(t,l,h)
const {min,max,abs}=Math
const mix=T.MathUtils.lerp
const cuts=new WeakMap()
function cues(race){
  if(cuts.has(race))return cuts.get(race)
  const events=race.events||[]
  const find=(type,test=()=>true)=>events.find(e=>e.type===type&&test(e))
  const rib=find('rib',e=>race.specs[e.lane].contours?.[e.wheel])||find('rib')
  const seq={
    water:find('water')?.t??Infinity,rib,
    deck:find('bridge')?.t??Infinity,
    jump:find('jump',e=>e.x>train.start-8&&e.x<train.end)?.t??Infinity,
    hit:find('train')||find('fall')||find('land',e=>e.x>train.start),
    pages:events.filter(e=>e.type==='paper')
  }
  cuts.set(race,seq)
  return seq
}

// All cuts use the saved clock, even when the user seeks backwards.
export function direct(look,a,t,st,mode,race,slow){
  const phone=a<.94,shift=phone?-.26:0,dx=st[0].x-st[1].x
  const gap=abs(dx),lead=dx>=0?0:1,front=st[lead],back=st[1-lead]
  const x=(front.x+back.x)*.5,y=(front.y+back.y)*.5
  const z=i=>i?-2.05:2.05
  const focus=(i,xOffset,dy,dz,tx,ty,angle=42)=>{
    const s=st[i],side=i?-1:1
    const scale=phone?1.12/a:1
    look(s.x+xOffset*scale,s.y+dy,z(i)+dz*scale*side,s.x+tx,s.y+ty,z(i),angle,shift)
  }
  const both=(height=4,oblique=4)=>{
    const d=max(10.55,(gap+7.25)*1.23/a+2.6)
    look(x+oblique,y+height+d*.087,d,x+.28,y+.91,0,45,shift)
  }
  const chase=()=>{
    const k=1-lead
    const off=phone?1.8:3.1
    const d=phone?max(11,5.25/a):9.35
    look(back.x-d,back.y+3.68,z(k)*.49+(k?-off:off),back.x+3,back.y+.82,z(k)*.37,phone?56:42,shift)
  }
  if(mode===1||mode===2){
    const i=mode-1,s=st[i]
    const d=phone?max(10,4.1/a):8.3
    return look(s.x-d,s.y+2.7,z(i)+1.62*Math.sin(t*.85),s.x+2.1,s.y+.68,z(i),phone?53:43,shift)
  }
  if(mode===3)return gap>21?chase():both(5,1.3)
  const seq=cues(race)
  const highlight=slow>=0?race.highlight:null
  if(highlight&&abs(t-highlight.t)<1.02){
    if(highlight.type==='corner'||highlight.type==='rib'){
      const axle=race.specs[slow].axles[highlight.wheel]
      return focus(slow,axle+1,.78,3.8,axle-.16,.52,42)
    }
    if(highlight.type==='bridge'||highlight.type==='mud')return focus(slow,2.25,1.96,6.35,.1,.76)
  }
  const page=seq.pages.find(e=>t>e.t-.94&&t<e.t+.247)
  const winnerAt=min(...race.times)
  const inFinish=t>winnerAt-.31&&t<winnerAt+.047
  if(page&&!inFinish){
    const s=st[page.lane],after=max(0,s.x-paper.x)
    const d=max(8.7,10.96/a)
    const p=smooth(t,page.t,page.t+.35)
    return look(paper.x+d+after*.83,2.1+1.4*p,1.38+4.1*p,paper.x+after*.8,1.31,0,45,shift)
  }
  if(front.x>paper.x-4){
    const i=t>winnerAt+.07?1-lead:lead
    if(gap<8)return both(4.4,.4)
    if(st[i].x<paper.x-15&&t>winnerAt+.34)return chase()
    return focus(i,3.8,1.86,7.84,.29,.88)
  }
  if(t>seq.jump-.98&&t<seq.jump+5.68&&front.x<train.merge){
    const hit=seq.hit?.t??seq.jump+1.65
    // The live cut holds the leader until just before touchdown. Replay
    // starts wide so both trajectories are visible from the edge onward.
    const reveal=slow>=0?1:smooth(t,hit-.55,hit-.1)
    const w=st[seq.hit?.lane??lead],low=min(st[0].y,st[1].y)
    const mid=gap<38?x:w.x
    const cx=mix(front.x,mid,reveal)
    const cy=mix(front.y+.4,gap<38?(front.y+low)*.5+.25:w.y+.88,reveal)
    const frameGap=gap<38?gap:0
    const d=mix(max(13,10.5/a),max(19.2,min(78,(frameGap+11)*1.24/a)),reveal)
    const target=slow>=0&&!phone?1-.13*reveal:1
    return look(cx+mix(-4,1.8,reveal),cy+mix(2.84,1.69,reveal),d*target,cx+.49,cy,0,47,shift)
  }
  if(t>seq.deck-.51&&t<seq.deck+2.34){
    const L=bridge.end-bridge.start
    const detail=phone?.72:.46
    const p=detail*smooth(t,seq.deck-.05,seq.deck+.73)*(1-smooth(t,seq.deck+1.23,seq.deck+1.94))
    const tx=mix(bridge.pivot,gap<23?x:st.find(s=>s.support==="bridge")?.x??bridge.pivot,p)
    const d=max(15,(L+4)*1.09/a*(1-p))
    return look(tx,bridge.y+max(3,d*.136),d,tx,bridge.y,0,50,shift)
  }
  if(st.some(s=>s.wet>.006)&&front.x<water.end+34){
    const wet=st.find(s=>s.wet>.006)
    const depth=smooth(t,seq.water+.9,seq.water+2.32)*(1-smooth(wet.x,water.end-42,water.end-25))
    const tx=gap<14?x:wet.x
    const spread=gap<14?smooth(gap,2,12):0
    const d=max(10.1,mix(10.5,8.9,depth)/a)+8.1*spread
    const angle=mix(.82,1.32,depth)+spread*mix(.69,.235,depth)
    const h=mix(3.75,water.level-.59,depth)
    const laneZ=gap<14?0:z(st.indexOf(wet))
    return look(tx+d*Math.sin(angle),h,laneZ+d*Math.cos(angle),tx,mix(.45,wet.y+.79,depth),laneZ,44,shift)
  }
  if(seq.rib&&t>seq.rib.t+.37&&t<seq.rib.t+2.78){
    const {lane:i,wheel}=seq.rib,axle=race.specs[i].axles[wheel]
    const s=st[i]
    const d=max(3.42,3.45/a)
    return look(s.x+axle+1.31,s.y+.81,z(i)+(i?-d:d),s.x+axle-.26,s.y+.54,z(i),43,shift)
  }
  if(front.x>mud.start&&front.x<mud.end&&gap<10){
    const f=smooth(front.x,mud.start,mud.end)
    return both(1.82+f*2.7,4.6-f*11)
  }
  if(t<2.66){
    const d=max(8.35,8.35/a)
    return look(x-d-t*.89,1.18+1.2*t,.31+t*.58,x+2,.85,0,48,shift)
  }
  if(gap>13||front.x>train.start-84&&front.x<train.start-8){
    if(gap>45&&Math.floor(t/3)%2===0)return focus(lead,4.62,2.1,7.2,.19,.88)
    return chase()
  }
  if(st.some(s=>s.air||s.pitch>.096))return both(2.3,1.6)
  return both(3.42,dx>0?-4.86:4.86)
}
