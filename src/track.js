// Distances (m), time from the starting signal (s), shared by both lanes.
export const FINISH = 1582
export const track = {
  water:{start:36,end:127,level:0,depth:2.55,current:8.4},
  mud:{start:143,end:267,ribs:Array.from({length:26},(_,i)=>149+4.5*i),height:.07},
  bridge:{start:425,end:479,pivot:452,y:4,limit:.063},
  train:{start:791,end:829.5,exit:984,merge:1084,y:0,length:194,speed:14,arrival:44.4,pit:-10,lip:6.5},
  paper:{x:1540},
  sections:[
    {id:'water', name:'Лунный брод',start:0,end:135},
    {id:'mud', name:'Грязная верфь',start:135,end:275},
    {id:'bridge', name:'Мост-качели',start:275,end:549},
    {id:'train', name:'Ночной экспресс',start:549,end:1084},
    {id:'paper', name:'Сквозь рисунок',start:1084,end:FINISH}
  ]
}
const {water:w,mud:m,bridge:b,train:q}=track
const ease = t => t<=0 ? 0 : t>=1 ? 1 : t*t*(3-2*t)
export const trainX = t => (q.start+q.exit)/2 + q.speed*(t-q.arrival)
export const mudDepth = x => ease((x-m.start)/5)*ease((m.end-x)/5)
export const ribAt = x => Math.round((x-m.ribs[0])/(m.ribs[1]-m.ribs[0]))

// Only the fixed deck. The gap, moving bridge and train have separate
// contact surfaces. Upper and lower exits can coexist at the same x.
export function road(x,route='road') {
  if (route==='lower') return q.y
  if (x>w.start && x<w.end) {
    const k=ease((x-w.start)/22)*ease((w.end-x)/22)
    return w.level-k*(w.depth+.024*Math.cos((x-w.start)*3))
  }
  if (x>m.start && x<m.end) {
    const rib=m.ribs[ribAt(x)], d=Math.abs(x-rib)
    return -.16*mudDepth(x) + (d<.62 ? m.height*ease(1-d/.62) : 0)
  }
  if (x>=(b.start-66) && x<=b.end+48) {
    if (x<b.start) return b.y*ease((x-(b.start-66))/66)
    if (x<b.end) return b.y
    return (b.y-(b.end-b.pivot)*Math.tan(b.limit))*(1-ease((x-b.end)/48))
  }
  if (x>q.start-62 && x<q.merge) {
    if (x>=q.start) return q.lip*(1-ease((x-q.exit)/(q.merge-q.exit)))
    // Round off the start of the ramp, keep the full gradient at the lip.
    const u=x-(q.start-62)
    return q.lip*(u<18 ? u*u/36 : u-9)/53
  }
  return 0
}
export function slope(x,route) {
  if (route==='lower') return 0
  if (x>=b.end && x<b.end+.013) return 0
  if (x<=q.start && x>q.start-.013) return q.lip/53
  return (road(x+.0125,route)-road(x-.0125,route))*40
}

export function surface(x,lane) {
  if (x>=b.start && x<b.end) {
    const grade=Math.tan(lane.bridge), dx=x-b.pivot
    return {id:'bridge',y:b.y+grade*dx,grade,vx:-grade*dx*lane.omega,vy:dx*lane.omega}
  }
  if (x>=q.start && (x<q.end || lane.below)) {
    if (lane.pit) return {id:'pit',y:q.pit,grade:0,vx:0,vy:0}
    if (x>=q.exit) return {id:'lower',y:road(x,'lower'),grade:0,vx:0,vy:0}
    if (Math.abs(x-lane.trainX)<=q.length/2) {
      return {id:'train',y:q.y,grade:0,vx:q.speed,vy:0}
    }
    return {id:'pit',y:q.pit,grade:0,vx:0,vy:0}
  }
  return {id:'road',y:road(x),grade:slope(x),vx:0,vy:0}
}
