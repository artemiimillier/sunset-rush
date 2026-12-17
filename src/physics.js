// SI units. Each lane is a separate planar rigid body with two spring/damper
// contacts. Rendering, input order, frame rate and the other car never feed back.
import {FINISH,track,road,slope,surface,trainX,mudDepth,ribAt} from './track.js'
export {FINISH,track,road,slope,surface,trainX}
export const HZ = 240
const dt = 1 / HZ, G = 9.81, rho = 1.225
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const mix = (x, y, t) => x + (y - x) * t

// The sheet gives no real-world scale. The game sets an equal length, then
// integrates vertical strips of the traced body for volume and first moments.
// Density, width, engine and tyre construction are game assumptions.
export function spec(car) {
  const length = 4.2
  const ws = [...car.wheels].sort((a,b) => a.x - b.x)
  const p = car.profile, start = p[0].x, span = Math.max(.4, p[p.length-1].x - start)
  const radii = ws.map(w => clamp(length*w.r/span, .23, .79))
  const axles = ws.map((w,i) => clamp(((w.x - start)/span - .5)*length, i ? .64 : -1.83, i ? 1.83 : -.64))
  const wheelbase = axles[1] - axles[0]
  const r = (radii[0] + radii[1])/2, hub = (ws[0].y + ws[1].y)/2
  const top = p.reduce((n,q) => Math.min(n, q.t), 1)
  const height = clamp(r + (hub-top)*car.aspect*length/span, 1.12, 2.45)
  const width = clamp(1.62 + .47*r, 1.75, 1.95)
  const clearance = clamp(.45*r, .14, .32)
  const bodyY = t => Math.max(clearance, r + (hub-t)*(height-r)/Math.max(.05,hub-top))
  const outline = p.map(q => ({
    x: ((q.x - start)/span - .5)*length, hi:bodyY(q.t), lo:bodyY(q.d)
  }))
  const contours = ws.map((w,i) => {
    if (!Array.isArray(w.contour) || w.contour.length < 3) return null
    const points = w.contour.map(({x,y})=>({x:x*radii[i],y:y*radii[i]}))
    return points.every(v=>Number.isFinite(v.x+v.y)) ? points : null
  })
  let area = 0, mx = 0, my = 0, nose = 0, polar = 0
  for (let j = 1; j < p.length; j++) {
    const a = p[j-1], b = p[j]
    const x = ((a.x+b.x-2*start)/span - 1)*length/2
    const hi = bodyY((a.t+b.t)/2), lo = bodyY((a.d+b.d)/2)
    const dA = Math.max(.05,hi-lo)*(b.x-a.x)*length/span
    area += dA
    polar += dA*(x*x + (hi*hi + hi*lo + lo*lo)/3)
    mx += dA*x
    my += dA*(hi+lo)/2
    if (x > length*.28) nose += dA
  }
  const sport = clamp(1 - (height-1.18)*.57 - .38*nose/Math.max(1,height), 0, 1)
  const cd = .49 - .235*sport
  const frontalArea = width * (height - clearance*.6) * .84
  const shellMass = 62 * area * width
  // Integrate each pair of tyres about its axle, including the corners.
  const wheelArea = [], wheelInertia = []
  const tyreMass = radii.map((radius,i) => {
    const poly = contours[i]
    let area = 0, polar = 0
    if (poly) {
      for (let j=0; j<poly.length; j++) {
        const a = poly[j], b = poly[(j+1)%poly.length]
        const cross = a.x*b.y - b.x*a.y
        area += cross/2
        polar += cross*(a.x*a.x + a.x*b.x + b.x*b.x + a.y*a.y + a.y*b.y + b.y*b.y)/12
      }
    } else {
      area = Math.PI*radius**2
      polar = .5*area*radius**2
    }
    const mass = 17 + 97*Math.abs(area)/Math.PI
    wheelArea.push(Math.abs(area))
    wheelInertia.push(Math.max(.12, mass*Math.abs(polar)/Math.max(.01,Math.abs(area))))
    return mass
  })
  const mass = 735 + shellMass + tyreMass[0] + tyreMass[1]
  const comX = clamp((62*width*mx + axles[0]*tyreMass[0] + axles[1]*tyreMass[1])/mass, axles[0]+wheelbase*.25, axles[1]-wheelbase*.25)
  const comY = (735*(clearance+.26) + 62*width*my + radii[0]*tyreMass[0] + radii[1]*tyreMass[1])/mass
  const inertia = 735*((length*.85)**2/12 + comX**2 + (clearance+.26-comY)**2)
    + 62*width*(polar - 2*comX*mx - 2*comY*my + area*(comX**2+comY**2))
    + tyreMass.reduce((sum,m,i)=>sum + m*((axles[i]-comX)**2+(radii[i]-comY)**2),0)
  const power = 96 // the same 96 kW powertrain on every drawing
  return {length,width,height,radii,axles,wheelbase,clearance,area,mass,comX,comY,
          inertia,tyreMass,wheelArea,wheelInertia,contours,outline,cd,frontalArea,sport,power}
}

// Support in the tangent frame. A vertex supplies both height and a moment
// arm. Two coincident supports share the load across their common edge.
export function contact(poly, radius, angle) {
  if (!poly) return {reach:radius,lever:0,vertex:-1}
  const c=Math.cos(angle), s=Math.sin(angle)
  let reach=-Infinity, lever=0, vertex=-1, count=0
  for (let i=0; i<poly.length; i++) {
    const {x,y}=poly[i], depth=-x*s-y*c
    if (depth>reach+1e-8) {
      reach=depth; lever=x*c-y*s; vertex=i; count=1
    } else if (Math.abs(depth-reach)<1e-8) {
      lever+=x*c-y*s
      count++
    }
  }
  return {reach,lever:lever/count,vertex:count===1 ? vertex : -1}
}

// Integrate sealed sections submerged in the water. Displaced volume and
// the centre of buoyancy depend on the actual outline and body attitude.
function immersion(a,X,Y,c,s,vy,omega) {
  const {level}=track.water
  let volume=0, lift=0, moment=0
  for (let j=1; j<a.outline.length; j++) {
    const l=a.outline[j-1], r=a.outline[j]
    const dx=(l.x+r.x)/2-a.comX
    const base=(l.lo+r.lo)/2-a.comY, top=(l.hi+r.hi)/2-a.comY
    const low=Y+s*dx+c*base, high=Y+s*dx+c*top
    const ratio=clamp((level-Math.min(low,high))/Math.max(.001,Math.abs(high-low)),0,1)
    if (!ratio) continue
    const mid=c>0 ? mix(base,top,ratio/2) : mix(top,base,ratio/2)
    const arm=dx*c-s*mid
    // Effective transverse occupancy includes tapered ends and wheel wells.
    const dV=a.width*.39*(r.x-l.x)*(top-base)*ratio
    const dF=1000*dV*(G - 3.2*(vy+omega*arm))
    lift+=dF
    moment+=dF*arm
    volume+=dV
  }
  return {lift,moment,fraction:clamp(volume/(a.width*.39*a.area),0,1)}
}

function run(a) {
  const {mass,comX:cx,comY:cy,axles,radii,wheelbase}=a
  const {water,mud,bridge:b,train:q}=track
  const lane={bridge:0,omega:0,trainX:trainX(0),below:false,pit:false}
  const springs=axles.map((x,i)=>{
    const m=mass*Math.abs(axles[1-i]-cx)/wheelbase
    const travel=.058+.113*radii[i]
    const k=m*G/travel
    return {dx:x-cx,dy:radii[i]-cy,r:radii[i],travel,k,m,d:1.42*Math.sqrt(k*m)}
  })
  const stats={maxSpeed:0, jump:0, airtime:0, maxHeight:0, zeroTo100:null, landings:0}
  const events=[], lastVertex=[-1,-1], lastRib=[-1,-1], rate=[0,0]
  const frames=[], spin=[0,0], wheels=[...radii], load=[0,0]
  const splits=track.sections.map(()=>Infinity), marks=new Set()
  const hull=[0,.25,.5,.75,1].map(f=>a.outline[Math.round((a.outline.length-1)*f)])
  let X=cx, Y=cy, vx=0, vy=0, angle=0, omega=0
  let time=Infinity, airStart=null, lastX=0, prevV=0, stage=0
  let broken=false, paper=0
  for (let step=0; step<=HZ*60; step++) {
    const t=step*dt, c=Math.cos(angle), s=Math.sin(angle)
    const x=X-cx*c+cy*s, y=Y-cx*s-cy*c
    const once=type=>{
      if (!marks.has(type)) {
        marks.add(type)
        events.push({t,x,type})
      }
    }
    const next=track.sections[stage]
    if (next && x>=next.end) {
      splits[stage++]=t-dt*(x-next.end)/(x-lastX)
      if (stage===splits.length) time=splits[stage-1]
    }
    if (t<=time) {
      stats.maxSpeed=Math.max(stats.maxSpeed,vx)
      if (!stats.zeroTo100 && vx>=100/3.6) stats.zeroTo100=t-dt*(vx-100/3.6)/(vx-prevV)
    }
    lane.trainX=trainX(t)
    // Only a tyre that reaches the top of the far lip can land there.
    // Once under the deck the car can touch a roof, the pit or the exit.
    if (x>=q.start-3 && x<q.merge) {
      const axleX=x+axles[1]*c-radii[1]*s
      const axleY=y+axles[1]*s+radii[1]*c
      // Test clearance at the front axle's arrival. Ignore the tip of
      // the overhang while it is still crossing open air.
      if (!lane.arrived && axleX>=q.end) {
        lane.arrived=true
        lane.below=axleY-radii[1]<q.lip-.12
      }
      if (y<q.y-.65) {
        lane.pit=true
        once('fall')
      }
    }
    if (x>=q.merge && !lane.pit) lane.below=false

    let fx=-.5*rho*a.cd*a.frontalArea*vx*Math.abs(vx), fy=-mass*G, moment=0
    let bridgeMoment=0, support='air', wet=0, muck=0
    if (x>=water.start-2 && x<=water.end+2) {
      const h=immersion(a,X,Y,c,s,vy,omega)
      const depth=clamp((water.level-y)/(2*a.radii[0]),0,1)
      wet=clamp(h.fraction+.2*depth,0,1)
      if (wet>.01) once('water')
      const slip=vx-water.current
      fx-=.5*1000*.36*a.frontalArea*wet*slip*Math.abs(slip)
      fy+=h.lift
      moment+=h.moment
    }
    if (!broken && x>track.paper.x-a.length && x<track.paper.x+a.length) {
      const nose=hull[4]
      const dx=x+c*nose.x-s*(s>0 ? nose.lo : nose.hi)-track.paper.x
      if (dx>0) {
        once('paper')
        const blunt=a.width*(nose.hi-nose.lo)
        const stretch=1.05+.31*blunt
        paper=clamp(dx/stretch,0,1)
        const resistance=(10500+5100*blunt)*paper
        fx-=resistance
        moment+=resistance*(s*nose.x+c*(nose.hi+nose.lo)/2+y-Y)
        if (paper===1) { broken=true; once('tear') }
      } else paper=0
    }
    for (let i=0; i<2; i++) {
      const {dx,dy,r,k,d,m,travel} = springs[i]
      const rx = c*dx - s*dy, ry = s*dx + c*dy
      const u = X + rx, floor = surface(u,lane), grad = floor.grade, ny = 1/Math.sqrt(1+grad*grad), nx = -grad*ny
      const {reach,lever,vertex}=contact(a.contours[i],r,angle+spin[i]-Math.atan(grad))
      const inward = reach - (Y+ry-floor.y)*ny
      const compression = clamp(inward/Math.max(.4,c*ny-s*nx),-travel,.28)
      wheels[i] = r + compression
      if (inward <= -travel || c < .1) { load[i]=0; continue }
      const normalV = (vx - omega*ry-floor.vx)*nx + (vy + omega*rx-floor.vy)*ny
      const tyreV = rate[i]*lever
      const stop = Math.max(0, compression - Math.min(a.clearance*.58,travel))
      const n = clamp(k*(travel+compression) - d*(normalV + .09*tyreV) + m*stop*(950 - 500*normalV),0, 60*m*G)
      load[i] = n
      if (!n) continue
      support=floor.id
      if (support==='bridge') once('bridge')
      if (support==='train' && !marks.has('train')) {
        marks.add('train')
        events.push({t,x,type:'train',impact:-normalV})
      }
      const depth=mudDepth(u)
      const rib=ribAt(u)
      const ridge=depth>0 && Math.abs(mud.ribs[rib]-u)<.58
      muck=Math.max(muck,depth)
      if (depth>0) once('mud')
      if (ridge && lastRib[i]!==rib) {
        lastRib[i]=rib
        events.push({t,x,type:'rib',wheel:i,rib,load:n})
      }
      if (vertex>=0 && lastVertex[i]!==vertex && t<time) {
        events.push({t,x,type:'corner',wheel:i,vertex,load:n})
        lastVertex[i]=vertex
      }
      const v = (vx - omega*ry-floor.vx)*ny - (vy + omega*rx-floor.vy)*nx
      // Slip impulse from motor and ground torque. Angular momentum is
      // carried through free flight, including the jump across the crest.
      const I=a.wheelInertia[i]
      const rpm = Math.abs(rate[i])
      const torque = Math.min(5700,500*a.power/Math.max(1,rpm))*clamp((148-rpm)/18,0,1)
      const drive = t<time ? Math.min(torque,n*(1.12*reach+Math.max(0,lever))) :
        -Math.min(n*.84*reach, -rate[i]*I/dt)
      const free = rate[i]+(n*lever-drive)*dt/I
      const slip = v + free*reach
      // Clay shears under the tread. On a buried rib, the horizontal
      // projection of a corner can also transmit force through the wood.
      const bite=ridge ? .15+.54*Math.abs(lever)/Math.max(.15,reach) : 0
      const grip = (.98-depth*.61+bite)*n
      const traction = clamp(-slip/(dt*(reach*reach/I+1/mass)), -grip,grip)
      const rolling = n*(.011 + .0025/r + depth*.115)*Math.tanh(v*2)
        + depth*11.4*v*Math.abs(v)
      const thrust = traction-rolling
      const deltaL = n*lever+traction*reach-drive
      rate[i] += deltaL*dt/I
      const tx = n*nx + thrust*ny, ty = n*ny - thrust*nx
      if (floor.id==='bridge') bridgeMoment-=(u-b.pivot)*ty-(floor.y-b.y)*tx
      fx += tx
      fy += ty
      moment += (rx - s*compression)*ty - (ry+c*compression)*tx + n*lever+thrust*reach-deltaL
    }
    // Sample the outline at the nose, tail and belly, or the roof if inverted.
    let scrape=false
    for (const point of hull) {
      const dx=point.x-cx, dy=(c>0 ? point.lo : point.hi)-cy
      const rx=c*dx-s*dy, ry=s*dx+c*dy
      const floor=surface(X+rx,lane), grad=floor.grade, depth=floor.y-Y-ry
      if (depth<=0 || (!lane.arrived && X+rx>=q.end && x<q.merge)) continue
      const vel=vy+omega*rx-floor.vy-grad*(vx-omega*ry-floor.vx)
      const eff=1/(1/mass + rx*rx/a.inertia)
      const lift=eff*clamp(2450*depth-65*vel,0,290)
      const drag=lift*(grad+.21*Math.tanh(vx-floor.vx))
      if (floor.id==='bridge') bridgeMoment-=(X+rx-b.pivot)*lift+(floor.y-b.y)*drag
      fx-=drag
      fy+=lift
      moment+=lift*rx+ry*drag
      support=floor.id
      scrape=true
    }
    const air=!scrape && load[0]+load[1]<1 && !wet
    if (air && t<=time) {
      if (!airStart) airStart={t,x}
      stats.airtime+=dt
      stats.maxHeight=Math.max(stats.maxHeight,y-road(x))
    } else if (airStart) {
      stats.jump=Math.max(stats.jump,x-airStart.x)
      if (t-airStart.t>.12 && !wet) {
        stats.landings++
        events.push({...airStart,type:'jump'},{t,x,type:'land',support,impact:-vy})
      }
      airStart=null
    }
    if (step%4===0) {
      frames.push({x,y,v:vx,vy,pitch:angle,wheels:[...wheels],spin:[...spin],load:[...load],air,
        bridge:lane.bridge,trainX:lane.trainX,paper,broken,wet,mud:muck,support})
      if (t>=time+7) break
    }
    // A torsion spring returns each deck to rest, with physical end stops.
    lane.omega+=(bridgeMoment-350000*lane.omega-400000*lane.bridge)*dt/870000
    lane.bridge+=lane.omega*dt
    if (Math.abs(lane.bridge)>b.limit) {
      lane.bridge=Math.sign(lane.bridge)*b.limit
      lane.omega=0
    }
    lastX=x
    prevV=vx
    vx+=fx*dt/mass
    vy+=fy*dt/mass
    omega+=moment*dt/a.inertia
    X+=vx*dt
    Y+=vy*dt
    angle+=omega*dt
    if (lane.pit && X>q.exit-a.length/2) {
      X=q.exit-a.length/2
      vx=Math.min(0,vx)
    }
    for (let i=0;i<2;i++) spin[i]+=(rate[i]-omega)*dt
  }
  stats.time = time
  function at(seconds) {
    const q = clamp(seconds*HZ/4,0,frames.length-1), i = Math.floor(q), k = q-i
    const l = frames[i], h = frames[Math.min(i+1,frames.length-1)]
    const pair = key => [mix(l[key][0],h[key][0],k), mix(l[key][1],h[key][1],k)]
    const load = pair('load'), grounded = load.map(n => n > .5)
    const current=k<.5 ? l : h
    return {x:mix(l.x,h.x,k),y:mix(l.y,h.y,k),v:mix(l.v,h.v,k),vy:mix(l.vy,h.vy,k),
            pitch:mix(l.pitch,h.pitch,k),wheels:pair('wheels'),spin:pair('spin'),
            load,grounded,air:current.air,support:current.support,
            bridge:mix(l.bridge,h.bridge,k),trainX:trainX(clamp(seconds,0,60)),
            paper:mix(l.paper,h.paper,k),broken:current.broken,wet:mix(l.wet,h.wet,k),mud:mix(l.mud,h.mud,k)}
  }
  if (Number.isFinite(time)) events.push({t:time,x:FINISH,type:'finish'})
  return {time,stats,at,events,splits}
}

// Evaluate real contacts only. Compare the signed gap around the event,
// discount steady separation, and exclude braking after the first finish.
function chooseHighlight(runs,events,duration) {
  const cutoff=Math.min(duration,...runs.map(r=>r.time))
  const gap=t=>runs.length<2 ? 0 : runs[0].at(t).x-runs[1].at(t).x
  let best=null, bestScore=-Infinity
  const lastSample=new Map()
  for (const e of events) {
    if (e.t>cutoff || e.type==='finish') continue
    // A polygon can touch several consecutive corners in a single frame.
    if (e.type==='corner' || e.type==='rib') {
      const key=e.lane+e.type
      if (e.t-(lastSample.get(key)??-1)<.25) continue
      lastSample.set(key,e.t)
    }
    const before=Math.max(0,e.t-2), after=Math.min(cutoff,e.t+2)
    const gapBefore=gap(before), gapAfter=gap(after)
    const swing=Math.abs(gapAfter-gapBefore)
    const deviation=Math.abs(2*gap((before+after)/2)-gapAfter-gapBefore)
    const overtake=gapBefore*gapAfter<0 ? 1 : 0
    const impact=Math.max(0,e.impact||0)
    const score=.1*swing+deviation+overtake+.09*impact
      +(e.type==='train'||e.type==='fall' ? 1.3 : 0)
    if (score>bestScore) {
      bestScore=score
      best={...e,gapBefore,gapAfter}
    }
  }
  if (!best) best=events[0]??{lane:0,type:'start',t:0,x:0}
  return {...best,start:Math.max(0,best.t-2.3),end:Math.min(duration,best.t+2.1)}
}

// Split clocks are cumulative. A rematch compares each section in isolation,
// so a lead gained in the water is not counted again in the mud.
export function compareSplits(current,previous) {
  return current.splits.map((lane,i)=>lane.map((t,j)=>{
    const prior=previous?.splits?.[i]
    if (!Number.isFinite(t) || !Number.isFinite(prior?.[j])) return null
    const change=(t-(j ? lane[j-1] : 0))-(prior[j]-(j ? prior[j-1] : 0))
    return Number.isFinite(change) ? change : null
  }))
}

export function simulate(cars) {
  const specs = cars.map(spec), runs = specs.map(run)
  const times = runs.map(r => r.time)
  const events = runs.flatMap((r,lane)=>r.events.map(e=>({...e,lane}))).sort((a,b)=>a.t-b.t)
  const duration=Math.min(60,Math.max(...times))
  const highlight=chooseHighlight(runs,events,duration)
  return {specs,times,splits:runs.map(r=>r.splits),events,duration,highlight,
          states: t => runs.map(r => r.at(t)), stats:runs.map(r => r.stats)}
}
