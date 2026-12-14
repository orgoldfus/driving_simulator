import { boulevard, inDistrict, orchard } from '../content/connection'
import { streets, parked as cityParked } from '../content/tel-aviv'
import { BUILDINGS } from '../content/buildings'
import { NEIGHBORHOOD, PARKING_BAYS } from '../content/neighborhood'
import { clamp, DT } from '../sim/geometry'
import { Simulation } from '../sim/session'
import type { DriveEvent, DriverInput, Point, SessionSpec, VehiclePose, WorldSnapshot } from '../sim/types'
import { VEHICLE_LENGTH, VEHICLE_WIDTH, type VehicleFactory } from '../sim/vehicle'
import { icon } from '../ui/icons'

type Run = DriverInput & { yaw: number; pitch: number }
type Observer = (state: WorldSnapshot, events: readonly DriveEvent[], yaw: number) => void
type Sample = { state: WorldSnapshot; controls: Run }
const idle: Run = { tick: 0, steer: 0, brake: 0, throttle: 0, actions: [], yaw: 0, pitch: 0 }

// Keep only input changes, never whole worlds. Re-simulating from the seed also
// reconstructs state the renderer can't see (suspension, queued traffic, etc.).
export class Recording {
  private runs: Run[] = []
  private destinations = new Map<number, string | null>()
  private end = 0

  constructor(readonly spec: SessionSpec, private readonly factory: VehicleFactory) {}

  get tick() { return this.end }

  record(input: DriverInput, snapshot: WorldSnapshot, yaw: number, pitch: number) {
    const last = this.runs.at(-1) ?? idle
    if (input.actions.length || input.steer !== last.steer || input.brake !== last.brake ||
        input.throttle !== last.throttle || yaw !== last.yaw || pitch !== last.pitch) {
      this.runs.push({ ...input, yaw, pitch })
    }
    this.end = snapshot.tick
  }

  destination(id: string | null) {
    this.destinations.set(this.end, id)
  }

  private async simulate(sim: Simulation, end: number, visit: (state: WorldSnapshot, controls: Run, events: readonly DriveEvent[]) => void,
    progress?: (fraction: number) => boolean) {
    let index = 0
    let run = idle
    let start = performance.now()
    for (let tick = 0; tick <= end; tick++) {
      if (this.runs[index]?.tick === tick) run = this.runs[index++]
      // Gear shifts and indicator toggles are edges, even with held pedals.
      const controls = tick === run.tick ? run : { ...run, tick, actions: idle.actions }
      const result = tick ? sim.step(controls) : null
      if (sim.tick !== tick) throw new Error('Replay stopped before the recorded position')
      visit(sim.snapshot, controls, result?.events ?? [])
      if (this.destinations.has(tick)) sim.setDestination(this.destinations.get(tick)!)
      if (performance.now() - start > 24 && tick < end) {
        await new Promise(resolve => setTimeout(resolve, 0))
        if (progress && !progress(tick / end)) return
        start = performance.now()
      }
    }
  }

  async restore(sim: Simulation, tick: number, onStep?: Observer): Promise<Recording> {
    const branch = new Recording(this.spec, this.factory)
    branch.end = clamp(Math.floor(tick), 0, this.tick)
    sim.start(this.spec)
    await this.simulate(sim, branch.end, (state, run, events) => {
      if (state.tick) onStep?.(state, events, run.yaw)
    })
    branch.runs = this.runs.filter(run => run.tick <= branch.end)
    for (const [at, id] of this.destinations) if (at <= branch.end) branch.destinations.set(at, id)
    return branch
  }

  async clip(tick: number, progress?: (fraction: number) => boolean) {
    const start = Math.max(0, tick - Math.round(10 / DT))
    const end = Math.min(this.end, tick + Math.round(2 / DT))
    const frames: Sample[] = []
    const sim = new Simulation(this.spec, this.factory)
    try {
      await this.simulate(sim, end, (state, controls) => {
        if (state.tick < start) return
        const nearby = (p: Point) => Math.abs(p.x - state.player.x) < 54 && Math.abs(p.z - state.player.z) < 54
        frames.push({ controls, state: { ...state, navigation: null,
          vehicles: state.vehicles.filter(nearby), pedestrians: state.pedestrians.filter(nearby) } })
      }, progress)
      return frames
    } finally {
      sim.dispose()
    }
  }
}

function draw(ctx: CanvasRenderingContext2D, frames: Sample[], index: number, parking: boolean) {
  const { state, controls } = frames[index]
  const { player } = state
  const { width, height } = ctx.canvas
  const scale = height / (parking ? 19 : 46)
  ctx.resetTransform()
  ctx.fillStyle = '#425649'
  ctx.fillRect(0, 0, width, height)
  ctx.translate(width / 2, height / 2)
  ctx.scale(scale, scale)
  ctx.translate(-player.x, -player.z)

  function at(p: Point, heading: number, paint: () => void) {
    ctx.save()
    ctx.translate(p.x, p.z)
    ctx.rotate(heading)
    paint()
    ctx.restore()
  }
  function disc(p: Point, radius: number, fill: string) {
    ctx.beginPath()
    ctx.arc(p.x, p.z, radius, 0, 2 * Math.PI)
    ctx.fillStyle = fill
    ctx.fill()
  }
  function line(path: readonly Point[], color: string, width: number) {
    ctx.beginPath()
    for (const p of path) ctx.lineTo(p.x, p.z)
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.stroke()
  }
  const city = !!state.telAviv
  if (Math.abs(player.x - (city ? boulevard : orchard).x) < 85) {
    const offset = inDistrict({ x: 0, z: 0 }, city)
    ctx.save()
    ctx.translate(offset.x, offset.z)
    for (const road of city ? NEIGHBORHOOD.roads : streets) line(road.points, '#333e43', road.width)
    ctx.restore()
  }
  if (state.telAviv) {
    ctx.lineCap = ctx.lineJoin = 'round'
    for (const road of streets) line(road.points, '#333e43', road.width)
  } else {
    const { roads, crossings, obstacles } = NEIGHBORHOOD
    ctx.lineJoin = ctx.lineCap = 'round'
    for (const road of roads) line(road.points, '#819186', road.width + 2.1)
    for (const road of roads) line(road.points, '#333e43', road.width)
    for (const bay of PARKING_BAYS) {
      at(bay, bay.heading, () => {
        ctx.fillStyle = '#333e43'
        ctx.fillRect(-bay.width/2, -bay.length/2, bay.width, bay.length)
      })
    }
    for (const road of roads) {
      if (road.oneWay || road.points.length !== 2) continue
      const [a,b] = road.points
      const length = Math.hypot(b.x-a.x, b.z-a.z)
      if (length < 12) continue
      at(a, Math.atan2(b.z-a.z, b.x-a.x), () => {
        const stripe = (z: number) => line([{x:4,z}, {x:length-4,z}], '#b9c3bb', .12)
        if (road.lanesPerDirection) { stripe(-.16); stripe(.16) }
        ctx.setLineDash([2.2, 2.5])
        if (road.lanesPerDirection) { stripe(-road.width/4); stripe(road.width/4) }
        else stripe(0)
      })
    }
    for (const item of [...obstacles, ...BUILDINGS]) {
      const range = 54 + (item.width + item.length) / 2
      if (Math.abs(item.x - player.x) > range || Math.abs(item.z - player.z) > range) continue
      if (item.kind === 'island') disc(item, item.width/2, '#607b54')
      else at(item, item.heading, () => {
        ctx.fillStyle = item.id === 'marina-basin' ? '#387e91' : '#65716a'
        ctx.fillRect(-item.width/2, -item.length/2, item.width, item.length)
        ctx.strokeStyle = '#859087'
        ctx.lineWidth = .14
        ctx.strokeRect(-item.width/2, -item.length/2, item.width, item.length)
      })
    }
    for (const c of crossings) at(c, c.heading, () => {
      ctx.fillStyle = '#b0b9b7'
      for (let x = .3; x < c.width-.4; x += .9) ctx.fillRect(x-c.width/2, -c.length/2, .48, c.length)
    })
    for (const c of NEIGHBORHOOD.controls) {
      at(c.line, c.heading, () => {
        ctx.fillStyle = '#dde1d8'
        ctx.fillRect(-c.laneWidth/2, -.15, c.laneWidth, .3)
      })
      const phase = state.signals.find(signal => signal.id === c.id)?.phase
      if (phase) {
        disc(c, 1, '#16221e')
        disc(c, .73, phase === 'green' ? '#7bf0a4' : phase === 'amber' ? '#ffca78' : '#fa7163')
      } else at(c, c.heading, () => {
        ctx.beginPath()
        const n = c.kind === 'stop' ? 8 : 3
        for (let i=0; i<n; i++) ctx.lineTo(Math.sin(i*2*Math.PI/n), Math.cos(i*2*Math.PI/n))
        ctx.closePath()
        ctx.fillStyle = c.kind === 'stop' ? '#e7584c' : '#fff'
        ctx.fill()
        ctx.lineWidth = .2
        ctx.strokeStyle = c.kind === 'stop' ? '#fff' : '#e7584c'
        ctx.stroke()
      })
    }
  }
  line(frames.slice(Math.max(0,index-180),index+1).map(({ state: sample }) =>
    !!sample.telAviv === city ? sample.player : inDistrict(sample.player, city)), '#67d6f6', .21)
  at(player, player.heading + controls.yaw, () => {
    line([{x:0,z:0},{x:0,z:-5}], '#a8e6ff', .18)
    line([{x:-.6,z:-4.25},{x:0,z:-5},{x:.6,z:-4.25}], '#a8e6ff', .18)
  })
  function vehicle(car: VehiclePose, fill: string) {
    at(car, car.heading, () => {
      const x = VEHICLE_WIDTH/2, z = VEHICLE_LENGTH/2
      ctx.beginPath()
      ctx.roundRect(-x, -z, x*2, z*2, .36)
      ctx.fillStyle = fill
      ctx.fill()
      ctx.strokeStyle = car === player ? '#eff9ff' : '#1d2526'
      ctx.lineWidth = .12
      ctx.stroke()
      ctx.fillStyle = '#27363b'
      ctx.fillRect(-.72,-1.26,1.44,.61)
      ctx.fillRect(-.72,.92,1.44,.37)
      for (const side of [-1,1]) {
        ctx.fillStyle = '#fff4cc'
        ctx.fillRect(side*.59-.17,-z+.06,.34,.17)
        ctx.fillStyle = car.brake > .02 ? '#ff5347' : '#90352a'
        ctx.fillRect(side*.59-.2,z-.34,.4,.27)
      }
      const signal = car === player ? state.turnSignal?.direction : car.indicator
      if (signal) {
        const x = signal === 'right' ? .96 : -.96
        for (const z of [1.66, -1.66]) disc({x,z}, .23, '#ffb536')
      }
    })
  }
  for (const car of state.telAviv ? cityParked : NEIGHBORHOOD.parked) {
    if (Math.abs(car.x-player.x) < 85 && Math.abs(car.z-player.z) < 85) vehicle(car, '#869490')
  }
  for (const car of state.vehicles) vehicle(car, '#f6ecd4')
  vehicle(player, '#55cdff')
  for (const walker of state.pedestrians) {
    disc(walker, .58, '#251e13')
    disc(walker, .44, '#ffbb5a')
  }
}

const copy = {
  en: {
    replay: 'Replay', close: 'Back', prepare: 'Preparing replay', error: 'Could not load this replay.',
    play: 'Play', pause: 'Pause', speed: 'Playback speed', seek: 'Replay position', here: 'Retry from here',
    retry: 'Retry approach', driver: 'Your car & view direction', walker: 'Pedestrian', signal: 'Signal',
    gas: 'Throttle', brake: 'Brake', steer: 'Steering', time: 'Marked moment',
  },
  he: {
    replay: 'הילוך חוזר', close: 'חזרה', prepare: 'ההילוך החוזר בהכנה', error: 'טעינת ההילוך החוזר נכשלה.',
    play: 'ניגון', pause: 'השהיה', speed: 'מהירות ניגון', seek: 'מיקום בהילוך החוזר', here: 'ניסיון נוסף מכאן',
    retry: 'חזרה לתחילת התמרון', driver: 'הרכב שלך וכיוון המבט', walker: 'הולך רגל', signal: 'איתות',
    gas: 'האצה', brake: 'בלימה', steer: 'היגוי', time: 'הרגע המסומן',
  },
}

function clock(tick: number) {
  const seconds = Math.floor(tick * DT)
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}

export function showReplay(root: HTMLElement, locale: 'en'|'he', recording: Recording, tick: number,
  title: string, close: () => void, retry: (tick: number) => void) {
  const t = copy[locale]
  const moment = clamp(Math.floor(tick), 0, recording.tick)
  const approach = Math.max(0, moment - Math.round(6 / DT))
  const dialog = document.createElement('dialog')
  dialog.className = 'replay'
  dialog.setAttribute('aria-labelledby','replay-title')
  dialog.innerHTML = `
    <header><div><small>${t.replay} · <bdi>${clock(moment)}</bdi></small><h2 id="replay-title"></h2></div>
      <button class="secondary-button" autofocus>${t.close}</button></header>
    <p role="status">${t.prepare}…</p>
    <section hidden>
      <canvas width="1440" height="750" aria-label="${t.replay}"></canvas>
      <div class="replay-legend"><span>${t.driver}</span><span>${t.walker}</span></div>
      <div class="replay-data"><strong dir="ltr"></strong>
        <span>${t.gas} <bdi></bdi></span><span>${t.brake} <bdi></bdi></span>
        <span>${t.steer} <bdi></bdi></span><span>${t.signal} <bdi></bdi></span>
      </div>
      <div class="replay-transport" dir="ltr">
        <button class="icon-button"></button>
        <div class="replay-track"><i title="${t.time}"></i><input type="range" min="0" value="0" aria-label="${t.seek}"></div>
        <output></output>
        <select aria-label="${t.speed}"><option value="0.25">¼×</option><option value="0.5">½×</option><option value="1" selected>1×</option></select>
      </div>
    </section>
    <footer>
      <button class="secondary-button" hidden>${t.here}</button>
      <button class="primary-button">${t.retry} · <bdi>${clock(approach)}</bdi></button>
    </footer>`
  dialog.querySelector('h2')!.textContent = title
  const [back, play, here, again] = dialog.querySelectorAll('button')
  const status = dialog.querySelector('p')!
  const track = dialog.querySelector('input')!
  const rate = dialog.querySelector('select')!
  const data = dialog.querySelector('.replay-data')!
  const [gas, brake, steer, signal] = data.querySelectorAll('bdi')
  const time = dialog.querySelector('output')!
  let raf = 0
  function finish(at?: number) {
    cancelAnimationFrame(raf)
    dialog.close()
    dialog.remove()
    if (at === undefined) close()
    else retry(at)
  }
  back.onclick = () => finish()
  again.onclick = () => finish(approach)
  dialog.oncancel = event => { event.preventDefault(); finish() }
  root.append(dialog)
  dialog.showModal()
  recording.clip(moment, fraction => {
    status.textContent = t.prepare + ' ' + Math.round(fraction * 100) + '%'
    return dialog.open
  }).then(frames => {
    if (!dialog.open) return
    const ctx = dialog.querySelector('canvas')!.getContext('2d')!
    const first = frames[0].state.tick
    const end = frames.length - 1
    track.max = String(end)
    dialog.querySelector('i')!.style.left = ((moment - first) / Math.max(1, end) * 100) + '%'
    let position = 0
    let previous = 0
    let playing = false
    function render() {
      const index = Math.floor(position)
      const { state, controls } = frames[index]
      track.value = String(index)
      draw(ctx, frames, index, recording.spec.mode === 'parking')
      time.textContent = clock(state.tick)
      data.querySelector('strong')!.textContent = Math.round(state.player.speed * 3.6) + ' km/h'
      gas.textContent = Math.round(controls.throttle * 100) + '%'
      brake.textContent = Math.round(controls.brake * 100) + '%'
      steer.textContent = controls.steer > 0 ? '→' : controls.steer < 0 ? '←' : '—'
      signal.textContent = state.turnSignal ? state.turnSignal.direction === 'right' ? '→' : '←' : '—'
      here.disabled = playing || state.tick >= moment
    }
    function frame(now: number) {
      if (!dialog.open) return
      if (previous) position = Math.min(end, position + (now - previous) * Number(rate.value) / (1000 * DT))
      previous = now
      if (position >= end) setPlaying(false)
      else { render(); raf = requestAnimationFrame(frame) }
    }
    function setPlaying(next: boolean) {
      cancelAnimationFrame(raf)
      previous = 0
      playing = next
      play.innerHTML = icon(next ? 'pause' : 'play')
      play.setAttribute('aria-label', next ? t.pause : t.play)
      render()
      if (next) raf = requestAnimationFrame(frame)
    }
    play.onclick = () => {
      if (position >= end) position = 0
      setPlaying(!playing)
    }
    track.oninput = () => { position = Number(track.value); setPlaying(false) }
    here.onclick = () => finish(first + Math.floor(position))
    status.hidden = true
    dialog.querySelector('section')!.hidden = false
    here.hidden = false
    setPlaying(!matchMedia('(prefers-reduced-motion: reduce)').matches)
  }).catch(error => {
    console.error(error)
    status.hidden = false
    status.textContent = t.error
  })
}
