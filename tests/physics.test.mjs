// node --test tests/physics.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import {FINISH, HZ, contact, compareSplits, track, surface, trainX, road, slope, spec, simulate} from '../src/physics.js'

// Same normalised measurements as the photo scanner. No image, random seed
// or vehicle name is required by the solver.
function drawing({aspect=.444, rear=.112, front=rear, a=.211, b=.79, hub=.72, box=0}={}) {
  const profile = Array.from({length:97}, (_,i) => {
    const x = i/96
    return {x,t:.075+Math.max(0, Math.abs(x-.47)-.13)*1.24*(1-box),d:hub+.03}
  })
  return {profile,aspect,wheels:[{x:a,y:hub,r:rear},{x:b,y:hub,r:front}]}
}
const coupé = drawing(), truck = drawing({aspect:.534,rear:.151,hub:.69,box:.1})
const race = simulate([coupé,truck])

test('five sections share fixed geometry, the moving platforms have their own frames', () => {
  assert.equal(HZ,240)
  assert.equal(track.sections.length,5)
  assert.equal(track.sections.at(-1).end,FINISH)
  assert.ok(track.paper.x<FINISH && road(76)<track.water.level)
  const {bridge:b,train:q}=track
  const deck=surface(b.pivot+10,{bridge:.03,omega:.04})
  assert.equal(deck.id,'bridge')
  assert.ok(deck.y>b.y && deck.vy>0)
  const x=q.end+10
  assert.ok(road(x)>q.y)
  assert.equal(surface(x,{below:true,trainX:x}).id,'train')
  assert.equal(surface(x,{below:true,trainX:x-2*q.length}).id,'pit')
  assert.ok(Math.abs(slope(0))<.001)
})

test('photo silhouette, wheel size and spacing enter the dynamics independently', () => {
  const normal = spec(coupé), tall = spec(drawing({aspect:.7}))
  assert.ok(tall.mass>normal.mass && tall.comY>normal.comY)
  assert.ok(tall.cd*tall.frontalArea>normal.cd*normal.frontalArea)
  const variants = [coupé, drawing({aspect:.7}), drawing({rear:.17}), drawing({a:.32,b:.7})]
  const r = simulate(variants)
  assert.ok(r.times[1]>r.times[0])
  assert.ok(r.states(2)[2].v < r.states(2)[0].v)
  assert.notEqual(r.stats[3].jump, r.stats[0].jump)
  assert.ok(r.specs.every(p=>p.power===normal.power))
})

test('no rival, lane, seed, paint, tie or replay bias', () => {
  const swapped = simulate([truck,coupé])
  const tie = simulate([coupé,{...coupé,name:'truck',color:'#123456',seed:42,demo:2}])
  const solo = simulate([coupé])
  assert.deepEqual(swapped.times,[race.times[1],race.times[0]])
  assert.equal(tie.times[0],tie.times[1])
  assert.equal(solo.times[0],race.times[0])
  for (const t of [20.1,0,7.44,11.02,13.33,1.88,18.5,23]) {
    assert.deepEqual(swapped.states(t),race.states(t).reverse())
    assert.deepEqual(tie.states(t)[0],tie.states(t)[1])
    assert.deepEqual(solo.states(t)[0],race.states(t)[0])
  }
})

test('static loads, independent axles, ballistic free flight and touchdown', () => {
  for (const [i,s] of race.states(0).entries()) {
    assert.deepEqual([s.x,s.y,s.v,s.pitch],[0,0,0,0])
    assert.deepEqual(s.wheels,race.specs[i].radii)
    assert.ok(Math.abs(s.load[0]+s.load[1]-race.specs[i].mass*9.81)<1e-6)
    let flight=0, oneAxle=0, landings=0
    for (let frame=1;frame<race.times[i]*60;frame++) {
      const prev = race.states((frame-1)/60)[i], now = race.states(frame/60)[i]
      if (now.grounded[0] !== now.grounded[1]) oneAxle++
      if (prev.air && !now.air) landings++
      if (prev.air && now.air) {
        assert.ok(Math.abs(now.vy-prev.vy+9.81/60)<1e-8)
        assert.ok(now.v<=prev.v)
        assert.ok(now.load.every(n=>n<1e-6))
        flight++
      }
    }
    assert.ok(oneAxle>2 && landings>=1 && flight>15)
    assert.ok(race.stats[i].jump>6)
  }
})

test('crossing is measured in world space with braking only afterwards', () => {
  assert.equal(race.duration,Math.max(...race.times))
  for (const [i,t] of race.times.entries()) {
    assert.ok(Math.abs(race.states(t)[i].x-FINISH)<.002)
    assert.ok(race.states(t-.1)[i].x<FINISH && race.states(t+.1)[i].x>FINISH)
    assert.ok(race.states(Math.min(60,t+1))[i].v < race.states(t)[i].v)
  }
})

test('extreme editor radii, mismatched wheels and short wheelbases stay stable', () => {
  let seed=41
  const u = () => (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  const inputs = [
    {aspect:.96,rear:.25,a:.5,b:.5,hub:.96,box:1},
    {aspect:.28,rear:.04,a:.5,b:.5,hub:.4},
    {aspect:.5,rear:.2,front:.04,a:.3,b:.85,hub:.85,box:.5},
    ...Array.from({length:24},()=>({aspect:.28+.68*u(),rear:.04+.21*u(),a:.045+.455*u(),
      b:.5+.455*u(),hub:.32+.64*u(),box:u(),front:.04+.21*u()}))
  ]
  for(const params of inputs){
    const result = simulate([drawing(params)])
    assert.ok(Number.isFinite(result.times[0]) || result.duration===60)
    for(let t=0;t<result.duration+6;t+=.05) {
      const [s]=result.states(t)
      assert.ok(s.y>track.train.pit-2 && s.y<20 && Number.isFinite(s.pitch) && Number.isFinite(s.v))
    }
  }
})

test('a square rolls from its face onto successive vertices with physical inertia', () => {
  const box = drawing()
  for (const w of box.wheels) w.contour=[{x:-1,y:-1},{x:1,y:-1},{x:1,y:1},{x:-1,y:1}]
  const a=spec(box), p=a.contours[0], r=a.radii[0]
  assert.equal(contact(p,r,0).reach,r)
  assert.equal(contact(p,r,0).lever,0)
  assert.ok(Math.abs(contact(p,r,Math.PI/4).reach-Math.SQRT2*r)<1e-8)
  assert.ok(a.mass>spec(coupé).mass && a.wheelInertia[0]>spec(coupé).wheelInertia[0])
  const result=simulate([coupé,box])
  assert.notEqual(result.times[0],result.times[1])
  assert.ok(result.events.filter(e=>e.type==='corner' && e.lane===1).length>4)
  assert.ok(result.states(1)[1].spin[0]<0)
})

test('a water crossing, grip, deck motion, lower roof and paper occur in one run', () => {
  assert.ok(race.duration>57 && race.duration<59)
  assert.ok(race.states(6).every(s=>s.wet>0))
  assert.ok(race.states(15).every(s=>s.mud>0))
  const [a,b]=race.states(29.76)
  assert.notEqual(a.bridge,b.bridge)
  const [upper,lower]=race.states(42)
  assert.ok(upper.y>lower.y+5 && lower.support==='train')
  assert.equal(upper.trainX,trainX(42))
  assert.equal(upper.trainX,lower.trainX)
  for (const [lane,splits] of race.splits.entries()) {
    assert.ok(splits.every((t,i)=>t>(splits[i-1]??0)))
    assert.equal(splits[4],race.times[lane])
    const events=race.events.filter(e=>e.lane===lane)
    for (const type of ['water','mud','rib','bridge','jump','land','paper','tear','finish']) {
      assert.ok(events.some(e=>e.type===type))
    }
    assert.ok(events.find(e=>e.type==='tear').x<FINISH)
  }
})

test('a replay selects a recorded contact and can be sampled out of order', () => {
  const h=race.highlight
  const states=race.states(h.t)
  assert.ok(h.start>=0 && h.start<=h.t && h.end>=h.t && h.end<=race.duration)
  assert.ok(race.events.some(e=>e.t===h.t && e.type===h.type && e.lane===h.lane))
  assert.notEqual(h.gapBefore,h.gapAfter)
  race.states(h.end)
  race.states(h.start)
  assert.deepEqual(race.states(h.t),states)
})

test('rematch isolates section deltas and marks an incomplete course', () => {
  const reference={splits:[[10,20,30,40,50],[8,19,31,42,55]]}
  const run={splits:[[9,19,30,41,51],[8,19,31,Infinity,Infinity]]}
  assert.deepEqual(compareSplits(run,reference),[[-1,0,1,1,0],[0,0,0,null,null]])
  assert.ok(compareSplits(race,race).flat().every(delta=>delta===0))
})
