import {track} from './physics.js'
// All the samples are generated locally. A short lookahead decouples the music
// clock from the render rate, while the two motors follow the actual cars.
const TAU = Math.PI * 2, sin = Math.sin, exp = Math.exp
const step = 60 / 144 / 4 // 18 bars in 30 seconds
const limit = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x))
const pitch = n => 2 ** (n / 12)
const midi = n => 440 * pitch(n - 69)

function* makeBank(bank) {
  const sr = 32000
  let seed = 12731
  const noise = () => (seed = Math.imul(seed, 16807) >>> 0) / 2147483648 - 1
  const sample = (name, seconds, fn) => {
    const b = new AudioBuffer({ numberOfChannels: 1, length: Math.round(seconds * sr), sampleRate: sr })
    const data = b.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = fn(i / sr, i) || 0
    bank[name] = b
    return data
  }
  // Two uneven firing orders, with slightly different exhaust resonances for
  // each cylinder. Integer cycle counts keep the idle loops continuous.
  for (let car = 0; car < 2; car++) {
    const cyl = car ? [1, .6, .84, .54, .7, .8] : [1, .68, .84, .57]
    let hiss = 0, rumble = 0
    sample('motor' + car, 1, t => {
      const position = (car ? 90 : 108) * t + .05 * sin(TAU * t * 9) + .09 * sin(TAU * t * 4)
      const x = position % 1, phi = TAU * x, strength = cyl[Math.floor(position) % cyl.length]
      hiss += .38 * (noise() - hiss)
      rumble += .055 * (noise() - rumble)
      const pulse = sin(phi) + .82 * sin(2 * phi) + .54 * sin((car ? 3 : 4) * phi) +
        .35 * sin(7 * phi) + .17 * sin(9 * phi)
      const exhaust = (pulse + 1.8 * hiss) * strength * exp(-2.4 * x)
      return Math.tanh(1.1 * exhaust + rumble + .21 * sin(phi) + .15 * sin(position * Math.PI))
    })
    yield
  }
  let low = 0, air = 0, last = 0
  sample('wind', 1.6, () => {
    air += .34 * (noise() - air)
    low += .015 * (air - low)
    return (air - low) * .58 + low * 1.3
  })
  sample('splash',1.18,t=>{
    air+=.11*(noise()-air)
    low+=.032*(air-low)
    const bubble=sin(TAU*(131*t+35*t*t)+1.2*sin(31*t))
    return (3.4*(air-low)+1.61*low+.09*bubble)*exp(-3.9*t)*(.7+.24*sin(55*t))
  })
  sample('tearing',.61,t=>{
    const n=noise(),snap=n-last
    last=n
    return (.41*n+.24*snap)*(.34+.58*Math.pow(.5+.5*sin(t*(331+50*sin(t*21))),4))*exp(-5.43*t)
  })
  sample('axle',1.28,t=>{
    const phase=TAU*(127*t+.75*sin(t*14)+.13*sin(t*81))
    const grain=.37+.63*Math.abs(sin(29*t))
    return grain*(.45*sin(phase)+.18*sin(2.94*phase)+noise()*.135)*exp(-1.88*t)
  })
  sample('rail',1.3,t=>{
    let n=0
    for(const f of [165,295,443,714,1204,1869])n+=sin(TAU*t*f)*exp(-t*(2.5+f*.004))*.28
    return n+noise()*.35*exp(-19*t)
  })
  yield
  sample('kick', .43, t => {
    const p = TAU * (48 * t + 2.45 * (1 - exp(-64 * t)))
    return Math.tanh(1.9 * sin(p)) * exp(-11 * t) + noise() * exp(-180 * t) * .27
  })
  sample('snare', .34, t => {
    const n = noise()
    low += .18 * (n - low)
    const snap = .6 * sin(TAU * (188 * t - .55 * exp(-75 * t))) * exp(-28 * t)
    const body = .72 * (n - low) * (.8 + .2 * sin(340 * t)) * exp(-16 * t)
    return snap + body
  })
  sample('hat', .35, t => {
    const n = noise(), high = n - last
    last = n
    return (.46 * high + .17 * sin(TAU * t * 6583)) * exp(-15 * t)
  })
  sample('clack', .13, t =>
    (.45 * sin(t * 5821) + .32 * sin(t * 2782) + .26 * sin(t * 9231) + noise() * .28) * exp(-39 * t))
  sample('thud', .45, t => {
    low += .22 * (noise() - low)
    return Math.tanh((sin(TAU * (55 * t - 1.45 * exp(-42 * t))) + 1.9 * low) * 1.2) * exp(-11 * t)
  })
  yield
  // Sample instruments at their central pitch. The attack and brightness
  // naturally get shorter and brighter towards the top of the keyboard.
  sample('bass', .86, t => {
    const p = TAU * (55 * t - .11 * exp(-125 * t))
    return Math.tanh(1.9 * (sin(p) + .38 * sin(2 * p) + (.16 + .31 * exp(-17 * t)) *
      (sin(3 * p) + .61 * sin(5 * p) + .51 * sin(7 * p)))) * exp(-1.6 * t)
  })
  yield
  sample('keys', 1.35, t => {
    const p = TAU * (440 * t + .032 * sin(t * 37) - .1 * exp(-96 * t))
    const reed = sin(p + .15 * sin(2 * p)) + .3 * sin(p * 1.007) + .24 * sin(p * 2.002)
    return (reed * .65 + .22 * sin(p * 3) * exp(-15 * t)) * exp(-4.3 * t)
  })
  yield
  sample('bell', 1.8, t => {
    const p = TAU * 880 * t
    return (.55 * sin(p) + .16 * sin(2.005 * p) + .23 * sin(3.008 * p) * exp(-4 * t) +
      .12 * sin(5.31 * p) * exp(-26 * t)) * exp(-3.2 * t)
  })
  yield
  sample('brass', 1.7, t => {
    const p = TAU * (440 * t + .068 * sin(t * 34) - .22 * (1 - exp(-74 * t)))
    const bloom = .7 + .28 * sin(t * 17) * exp(-6 * t)
    return Math.tanh(.58 * (sin(p) + .66 * sin(.991 * p) + .58 * sin(1.006 * p) +
      bloom * (.86 * sin(p * 2) + .65 * sin(p * 3) + .46 * sin(p * 4) + .38 * sin(p * 5))))
  })
  yield
  // Applause: diffuse room noise, scattered pairs of hand claps and a few
  // individual voices with rising and falling formants.
  const crowd = sample('crowd', 2.85, () => {
    low += .28 * (noise() - low)
    air += .12 * (low - air)
    return (low - air) * .72
  })
  for (let j = 0; j < 242; j++) {
    if (j % 60 === 0) yield
    let i = Math.floor((noise() + 1) * 1.38 * sr), z = 0
    const volume = .1 + .21 * noise() ** 2
    for (let k = 0; k < .066 * sr; k++, i++) {
      z += .5 * (noise() - z)
      crowd[i] += volume * z * exp(-k * 69 / sr) * (1 + .73 * sin(k * 320 / sr))
    }
  }
  for (let j = 0; j < 23; j++) {
    if (j % 6 === 0) yield
    const f = 335 + 145 * noise(), d = .66 + .3 * noise(), onset = (.6 + .56 * noise()) * sr | 0
    let p = 0
    for (let i = 0; i < sr * d; i++) {
      const x = i / sr / d, swell = sin(Math.PI * x)
      p += TAU * f / sr * (1 + .46 * sin(4 * x) + .014 * sin(x * 29))
      crowd[i + onset] += .029 * swell * (sin(p) + .62 * sin(2 * p) + .32 * sin(3 * p))
    }
  }
}

// D major. Syncopated toy keyboard hook, contrasting half-time bridge, then
// a higher answer and a two-bar sprint. Durations are sixteenth notes.
const chords = {
  D: [38, 57, 62, 66], A: [33, 57, 61, 64], B: [35, 54, 59, 62],
  G: [31, 55, 59, 62], E: [40, 55, 59, 64]
}
const bars = 'DABGGDABDGBAGEGADA'
const hooks = [
  [[0, 74, 3], [3, 73, 1], [4, 69, 2], [7, 66, 3], [10, 69, 2], [14, 71, 2]],
  [[0, 73, 3], [4, 69, 2], [6, 76, 3], [12, 73, 2], [14, 69, 1]],
  [[0, 71, 5], [6, 66, 2], [9, 69, 2], [12, 71, 2], [14, 74, 2]],
  [[0, 79, 3], [3, 78, 3], [6, 74, 4], [12, 71, 2]],
  [[0, 67, 2], [2, 71, 2], [4, 74, 3], [10, 71, 2], [14, 74, 2]],
  [[0, 78, 4], [6, 76, 2], [8, 74, 3], [12, 69, 2]],
  [[0, 76, 4], [8, 73, 3], [11, 76, 3]],
  [[0, 78, 6], [8, 74, 2], [12, 71, 2], [14, 73, 2]],
  [[0, 74, 6], [8, 69, 3], [12, 66, 2]],
  [[0, 71, 6], [8, 67, 3], [12, 69, 2]],
  [[0, 71, 2], [3, 74, 3], [6, 78, 6], [14, 74, 2]],
  [[0, 76, 2], [2, 73, 2], [4, 69, 4], [10, 73, 2], [14, 76, 2]],
  [[0, 79, 3], [3, 78, 1], [4, 74, 3], [8, 71, 2], [11, 74, 3]],
  [[0, 76, 4], [6, 71, 2], [8, 67, 2], [12, 71, 2], [14, 74, 1]],
  [[0, 79, 4], [4, 78, 2], [6, 74, 2], [10, 71, 2], [12, 74, 3]],
  [[0, 76, 3], [4, 73, 2], [7, 76, 2], [10, 81, 4]],
  [[0, 78, 3], [3, 74, 3], [6, 69, 2], [8, 74, 2], [10, 78, 2], [12, 81, 3]],
  [[0, 76, 3], [4, 69, 2], [6, 73, 2], [8, 76, 2], [10, 81, 3]]
]

export class RaceSound {
  constructor() {
    this.muted = false
    this.paused = false
    // Warm up in small batches on the garage screen. AudioContext itself
    // still opens only in response to a gesture.
    this.bank = {}
    this.synthesis = makeBank(this.bank)
    if (globalThis.AudioBuffer && globalThis.requestIdleCallback) {
      const warm = idle => {
        do {
          if (this.synthesis.next().done) return
        } while (idle.timeRemaining() > 12)
        requestIdleCallback(warm)
      }
      requestIdleCallback(warm)
    }
  }

  unlock(context) {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext
    if (!AC || !globalThis.AudioBuffer) return
    if (!this.ctx) {
      let c
      try { c = context || new AC({ latencyHint: 'interactive' }) } catch { return }
      this.ctx = c
      this.master = c.createGain()
      this.master.gain.value = this.muted ? 0 : .49
      const limiter = c.createWaveShaper()
      limiter.curve = Float32Array.from({ length: 2049 }, (_, i) => .93 * Math.tanh(1.53 * (i / 1024 - 1)))
      const hp = c.createBiquadFilter()
      hp.type = 'highpass'
      hp.frequency.value = 34
      this.out = hp
      this.gate=c.createGain()
      hp.connect(limiter).connect(this.gate).connect(this.master).connect(c.destination)
      while (!this.synthesis.next().done) { /* finish before the first sound */ }
      // Short asymmetric reflections give the sound the scale of a bedroom.
      for (const [sec, gain, pan] of [[.046, .105, -.84], [.079, .092, .84], [step * 3, .075, -.5]]) {
        const delay = c.createDelay(), g = c.createGain(), p = c.createStereoPanner()
        delay.delayTime.value = sec
        g.gain.value = gain
        p.pan.value = pan
        hp.connect(delay).connect(g).connect(p).connect(limiter)
      }
    }
    if (!this.paused && this.ctx.state !== 'running') this.ctx.resume().catch(() => {})
  }

  mute(value) {
    this.muted = !!value
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : .49, this.ctx.currentTime, .008)
  }

  pause(value) {
    this.paused = !!value
    const c = this.ctx
    if (c) (this.paused ? c.suspend() : c.resume()).catch(() => {})
  }

  start() {
    this.stop()
    this.unlock()
    const c = this.ctx
    if (!c) return
    this.bus = c.createGain()
    this.filter=c.createBiquadFilter()
    this.filter.type='lowpass'
    this.filter.frequency.value=18500
    this.bus.connect(this.filter).connect(this.out)
    this.lastTick=undefined
    this.cueIndex=0
    this.trainJump=undefined
    this.silent=false
    this.horn=false
    this.gate.gain.cancelScheduledValues(c.currentTime)
    this.gate.gain.setValueAtTime(1,c.currentTime)
    this.epoch = undefined
    this.next = -3
    this.loops = ['motor0', 'motor1', 'wind'].map((name, i) => {
      const src = c.createBufferSource(), gain = c.createGain(), pan = c.createStereoPanner()
      const filter = c.createBiquadFilter()
      src.buffer = this.bank[name]
      src.loop = true
      gain.gain.value = 0
      pan.pan.value = [-.53, .53, 0][i]
      filter.frequency.value = 860
      src.connect(filter).connect(gain).connect(pan).connect(this.bus)
      src.start(c.currentTime)
      return { src, gain, filter }
    })
  }

  stop() {
    if (this.paused) this.pause(false)
    if (!this.bus) return
    const at = this.ctx.currentTime
    this.bus.gain.setTargetAtTime(0, at, .009)
    this.gate.gain.setTargetAtTime(1,at,.01)
    for (const {src} of this.loops) src.stop(at + .065)
    this.loops = []
    this.bus = null
  }

  // A sample name or oscillator frequency, with optional pitch and pan sweeps.
  play(sound, at, amp, rate = 1, pan = 0, len = 0, attack = .002, release = .023, to = rate, panTo = pan) {
    const c = this.ctx, osc = typeof sound === 'number'
    const src = osc ? c.createOscillator() : c.createBufferSource()
    if (!osc) src.buffer = this.bank[sound]
    const dur = osc ? len : Math.min(len || Infinity, src.buffer.duration / rate)
    const freq = osc ? src.frequency : src.playbackRate
    const base = osc ? sound : 1
    freq.setValueAtTime(base * rate, at)
    if (to !== rate) freq.exponentialRampToValueAtTime(base * to, at + dur)
    const g = c.createGain()
    const env = g.gain
    env.setValueAtTime(0, at)
    env.linearRampToValueAtTime(amp, at + Math.min(dur / 2, attack))
    env.setValueAtTime(amp, at + Math.max(dur / 2, dur - release))
    env.exponentialRampToValueAtTime(.00001, at + dur)
    src.connect(g)
    const bus = this.bus || this.out
    if (pan || panTo) {
      const p = c.createStereoPanner()
      p.pan.setValueAtTime(limit(pan, -1, 1), at)
      if (panTo !== pan) p.pan.linearRampToValueAtTime(limit(panTo, -1, 1), at + dur)
      g.connect(p).connect(bus)
    } else g.connect(bus)
    src.start(at)
    src.stop(at + dur + .005)
  }

  // Consume each contact once on the playback clock. A replay starts at
  // its own timestamp, without a burst of old collisions or music notes.
  eventSound(e,at,slow){
    const p=e.lane?.52:-.52
    const base=slow?.78:1
    switch(e.type){
      case 'water':
        this.play('splash',at,.57,base,p)
        this.play('wind',at,.38,.63,p,1.34,.04,.74,1.42)
        break
      case 'mud':
        this.play('splash',at,.28,.59*base,p)
        this.play('thud',at,.15,.78,p)
        break
      case 'rib':
      case 'corner': {
        const rib=e.type==='rib',strength=limit((e.load||6000)/11500,.11,1)
        this.play('clack',at,(rib?.243:.12)*strength,base*(e.wheel?.71:.55),p)
        this.play('thud',at,(rib?.13:.075)*strength,base*(e.wheel?1.52:1.28),p,.115,.002,.081)
        if(rib)this.play('splash',at,.076,.78,p,.17,.002,.12)
        break
      }
      case 'bridge':
        this.play('axle',at,.27,base*(e.lane?.92:.76),p)
        this.play('wind',at+.14,.13,1.76,p,.8,.125,.4,.69,-p)
        break
      case 'jump':
        if(e.x<track.train.start-6||e.x>track.train.end)this.hit('jump',p)
        break
      case 'train':
        this.play('thud',at,.53,.83,p)
        this.play('rail',at,.61,.92*base,p)
        this.play('rail',at+.093,.23,.69*base,p)
        break
      case 'land':
        if(e.support==='train')break
        if(e.support==='pit')this.hit('crash',p)
        else {
          this.hit('land',p)
          this.play('wind',at,.31,1.95,p,.34,.01,.23,.74)
        }
        break
      case 'paper':
        this.play('tearing',at,.23,.76*base,p,.18)
        break
      case 'tear':
        this.play('tearing',at,.46,1.27*base,p)
        this.play('wind',at,.26,1.54,p,.5,.006,.42,.49,-p)
        break
      case 'finish':
        this.hit('finish',p)
        break
    }
  }

  effects(t,now,st,race,slow){
    const events=race.events||[]
    if(this.lastTick==null||t<this.lastTick){
      this.cueIndex=0
      while(this.cueIndex<events.length&&events[this.cueIndex].t<t-.035)this.cueIndex++
      this.trainJump=events.find(e=>e.type==='jump'&&e.x>=track.train.start-6&&e.x<track.train.end)
      this.touchDown=events.find(e=>e.type==='land'&&e.t>(this.trainJump?.t??Infinity))
    }
    const jump=this.trainJump?.t??Infinity
    if(!this.horn&&t>jump-1.6&&t<jump){
      this.horn=true
      for(const frequency of [183,234,292])this.play('brass',now,.072,frequency/440,-.68,1.16,.19,.48,frequency/477,.66)
    }
    const hush=t>=jump&&t<(this.touchDown?.t??jump+2.42)
    if(this.silent!==hush){
      this.silent=hush
      this.gate.gain.cancelScheduledValues(now)
      this.gate.gain.setTargetAtTime(hush?0:1,now,hush?.005:.0018)
    }
    const immersion=Math.max(...st.map(s=>s.wet||0))
    this.filter.frequency.setTargetAtTime(17700*Math.exp(-immersion*5.36),now,.098)
    while(this.cueIndex<events.length&&events[this.cueIndex].t<=t){
      const e=events[this.cueIndex++]
      if(t-e.t<.28)this.eventSound(e,now,slow)
    }
    this.lastTick=t
  }
  tick(t, speedA = 0, speedB = 0, airA = false, airB = false,st,race,slow) {
    if (!this.bus || this.paused || !Number.isFinite(t)) return
    const now = this.ctx.currentTime
    if(st&&race)this.effects(t,now,st,race,slow)
    if (this.epoch === undefined || Math.abs(now - this.epoch - t) > .09) this.epoch = now - t
    // Countdown and score share the game timeline. Skip stale notes after
    // sustained frame drops instead of playing them all on the same frame.
    while (!slow && this.next < 576) {
      const k = this.next
      const beat = k < 0 ? k : k * step
      if (beat > t + .22) break
      this.next++
      if (beat < t - .16) continue
      const at = Math.max(now, this.epoch + beat)
      if (k <= 0) {
        const f = k ? 523.25 : 1046.5
        this.play(f, at, .124, 1, 0, k ? .18 : .5, .003, k ? .05 : .24)
        this.play(f * 2, at, .035, 1, 0, .125, .003, .064)
        this.play('clack', at, .1, 1.43)
        if (!k) this.play('wind', at, .185, .36, -.58, .86, .16, .63, 1.27, .58)
      }
      if (k >= 0) this.score(k%288, at)
    }
    if (t > 61.4 && this.loops.length) {
      for (const {src} of this.loops) src.stop(now)
      this.loops = []
    }
    const fade = limit((60.95 - t) / 1.14)
    this.loops.forEach(({src, gain, filter}, i) => {
      const speed = limit((i ? speedB : speedA) || 0, 0, 1.45)
      const airborne = i ? airB : airA
      if (i === 2) {
        gain.gain.setTargetAtTime(.058 * speed * fade, now, .11)
        filter.frequency.setTargetAtTime(600 + speed * 2400, now, .06)
        return
      }
      const throttle = limit(speed / 1.05)
      const gear = (speed * 4.7) % 1
      const rev = limit(gear * 1.11) - limit((gear - .91) * 11)
      const pre = t < 0 ? (.5 - .5 * Math.cos(TAU * (t + .22 - .17 * i))) * (.85 + t * .1) : 0
      const rpm = .42 + pre + .72 * speed + .38 * rev * throttle + .042 * sin(t * 11 + i) + (airborne ? .32 : 0)
      src.playbackRate.setTargetAtTime(rpm, now, airborne ? .065 : .097)
      filter.frequency.setTargetAtTime((500 + 1430 * (rpm - .35))*(1-.82*(st?.[i].wet||0)), now, .072)
      const volume = t < 0 ? .086 + .079 * pre : (.12 - .023 * throttle + .009 * sin(2 * t + 3 * i))
      gain.gain.setTargetAtTime(volume * fade * (airborne ? .58 : 1), now, .048)
    })
  }

  score(k, at) {
    const b = Math.floor(k / 16), n = k % 16
    const chord = chords[bars[b]], bridge = b === 8 || b === 9, sprint = b >= 12
    if (b === 17 && n > 12) return
    const kick = bridge ? [0, 6, 11] : sprint ? [0, 4, 8, 10, 12] : b % 2 ? [0, 3, 8, 10] : [0, 6, 8, 11, 14]
    if (kick.includes(n)) this.play('kick', at, .33, 1)
    if (bridge ? n === 8 : n === 4 || n === 12) {
      this.play('snare', at, .25, 1.05)
      this.play('snare', at + .017, .116, .89, -.33)
    } else if (n === 15 && b % 4 === 3 || b === 17 && n > 5 || n > 12 && [7, 11].includes(b)) {
      this.play('snare', at, .08 + .008 * (n % 8), .94 + n / 60, n % 2 ? .4 : -.4)
    }
    if (n % 2 === 0 || !bridge && (n === 7 || sprint && n === 13)) {
      const open = n % 4 === 2
      this.play('hat', at + (n % 2 ? .012 : 0), open ? .107 : .069, open ? .87 : 1.18, open ? .35 : -.28, open ? .18 : .065)
    }
    if (n === 0 && b % 4 === 0) this.play('hat', at, .15, .41, -.65)
    const bass = bridge ? [0, 6, 10] : [0, 2, 3, 6, 8, 10, 11, 14]
    if (bass.includes(n)) {
      const up = n === 3 || n === 11 ? 12 : n === 14 && b % 2 ? 7 : 0
      this.play('bass', at, up ? .112 : .148, pitch(chord[0] + up - 33), 0, step * (bridge ? 4.8 : n % 4 === 2 ? 1 : 1.88), .004)
    }
    if ((bridge ? [0, 8] : [2, 6, 10, 14]).includes(n)) {
      for (let i = 1; i < 4; i++) {
        this.play('brass', at + i * .003, bridge ? .037 : .047, pitch(chord[i] - 69), i % 2 ? -.59 : .59,
          bridge ? .73 : .165, .019, bridge ? .41 : .078)
      }
    }
    const note = hooks[b].find(([when]) => n === when)
    if (note) {
      const f = pitch(note[1] - 69)
      this.play('keys', at, .133, f, -.09, note[2] * step + .08, .006, .098)
      this.play('keys', at + 3 * step, .035, f, .6, note[2] * step + .04, .005, .08)
      if (sprint || n === 0) this.play('bell', at, .05, f, .22, .61, .004, .27)
    }
  }

  hit(kind, pan = 0) {
    if (!this.ctx || this.paused) return
    const p = limit(pan || 0, -1, 1), at = this.ctx.currentTime
    const chime = (notes, gap, volume) => notes.forEach((key, i) =>
      this.play('bell', at + i * gap, volume, pitch(key - 81), p, 1.14, .003, .5))
    switch (kind) {
      case 'click':
        this.play('clack', at, .19, 1.54, p)
        this.play(780, at, .078, 1, p, .057, .003, .04, .51)
        break
      case 'select':
        chime([74, 81, 86], .059, .16)
        break
      case 'jump':
        this.play('wind', at, .24, .45, p, .72, .12, .54, 1.6, p * .3)
        this.play(284, at, .071, 1, p, .355, .04, .21, 3.2)
        this.play('clack', at, .14, .61, p)
        break
      case 'land':
        this.play('thud', at, .36, .95, p)
        this.play('clack', at + .046, .17, .52, p)
        this.play('clack', at + .107, .14, .74, p)
        break
      case 'boost':
        this.play('thud', at, .25, .75, p)
        this.play('wind', at, .32, .43, p, 1.18, .079, .84, 1.32, -p)
        this.play(128, at, .103, 1, p, .43, .04, .28, 4.1)
        this.play(228, at + .058, .065, 1, p, .49, .053, .28, 3.76)
        break
      case 'crash':
        this.play('thud', at, .4, .77, p)
        this.play('snare', at, .25, .67, p)
        this.play('wind', at, .22, .77, p, .57, .025, .44, .27)
        for (let i = 0; i < 20; i++) {
          this.play('clack', at + .018 * i + .0013 * i * i, .223 - i * .009,
            .46 + .77 * sin(i * 35 + p) ** 2, p * .6 + .67 * sin(13 * i))
        }
        break
      case 'bell':
        chime([81, 86], .075, .19)
        break
      case 'whoosh':
        this.play('wind', at, .264, 1.86, p || -.88, .61, .21, .35, .29, -(p || -.88))
        break
      case 'finish':
        this.play('hat', at, .21, .36, p)
        this.play('thud', at, .35, 1, p)
        this.play('crowd', at, .217, 1.07, p, 2.45, .13, .99)
        chime([74, 78, 81, 86], .069, .11)
        break
      case 'win':
        this.fanfare(at)
        break
    }
  }

  fanfare(at) {
    this.play('crowd', at, .28, .96, -.8, 2.95, .18, 1.23)
    this.play('crowd', at + .33, .28, .874, .8, 3.23, .3, 1.23)
    for (const [start, len, notes] of [
      [0, 2, [57, 62, 66, 69]], [2, 1, [59, 62, 67, 71]], [3, 1, [61, 64, 69, 73]],
      [4, 6, [62, 66, 69, 74]], [10, 2, [62, 67, 71, 79]], [12, 3, [61, 64, 69, 76]],
      [15, 1, [61, 64, 69, 73]], [16, 11, [62, 66, 69, 74]]
    ]) {
      const t = at + start * .134
      notes.forEach((key, i) => this.play('brass', t + .004 * i, i === 3 ? .14 : .086,
        pitch(key - 69), [-.64, .62, -.28, .2][i], len * .134, .023, len > 3 ? .27 : .054))
      this.play('bass', t, .19, pitch(notes[0] - 24 - 33), 0, len * .134, .004, .074)
      this.play('bell', t, .129, midi(notes[3]) / 440, .28)
      this.play('kick', t, .27, .97)
    }
    for (let i = 0; i < 16; i++) {
      this.play('snare', at + (8 + .5 * i) * .134, .072 + .006 * i, i % 2 ? 1.18 : 1.08, i % 2 ? .4 : -.4)
    }
    this.play('hat', at + 16 * .134, .26, .31, -.53)
    ;[62, 66, 69, 74, 78, 81, 86].forEach((key, i) =>
      this.play('bell', at + 2.28 + i * .092, .132, pitch(key - 81), -.64 + i * .22, 1.42, .003, .58))
  }
}
