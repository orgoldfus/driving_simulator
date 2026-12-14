import landings from '../content/city-landings.json'
import { city, controlsById, lights, orientation, point, start } from '../content/tel-aviv'
import { angleBetween, angleDelta, approach, distance, dot, DT, forward, minus, randomStream, right } from './geometry'
import type { PedestrianSnapshot, Point, SignalSnapshot, VehiclePose } from './types'

function track(coords: number[][]) {
  const points = coords.map(point)
  let length = 0
  const ends = points.map((p, i) => (length += distance(p, points[(i + 1) % points.length])))
  function sample(s: number) {
    s = ((s % length) + length) % length
    const i = ends.findIndex((end) => end > s)
    const a = points[i],
      b = points[(i + 1) % points.length]
    const t = (ends[i] - s) / distance(a, b)
    return { x: b.x + (a.x - b.x) * t, z: b.z + (a.z - b.z) * t }
  }
  return {
    length,
    pose: (s: number, span = 1.65) => ({ ...sample(s), heading: angleBetween(sample(s - span), sample(s + span)) }),
  }
}

const routes = city.loops.map(track)
const sidewalks = city.walks.map(({ p, busy, major }) => {
  const route = track([...p, ...p.slice(1, -1).reverse()])
  const center = route.pose(route.length / 4)
  return { route, center, busy, major }
})
const colors = ['#f2f1ec', '#acb3b8', '#394048', '#f1f0e9', '#47596d', '#892d31', '#d6d8d6', '#eeeae3', '#262934']
const shirts = ['#263859', '#edebe1', '#ce6848', '#23202c', '#769894', '#edbd6c', '#885a73', '#627c95']
const models = ['hatch', 'ev', 'crossover', 'saloon', 'hatch', 'van', 'crossover', 'taxi-saloon', 'hatch', 'saloon']

// A crossing may be shared by two OSM ways. Use one queue per physical crossing.
const crossings = city.crossings.flatMap((entry, i) => {
  const [j, x, z] = entry
  const ends = landings[i]
  if (!ends || city.crossings.slice(0, i).some(([, a, b], index) => landings[index] && Math.hypot(x - a, z - b) < 5))
    return []
  const heading = orientation(entry),
    road = city.roads[j]
  const control = lights.find((s) => distance(s, { x, z }) < 12 && Math.abs(Math.cos(s.heading - heading)) > 0.8)
  return [{ x, z, heading, control, ends, width: road.w, major: road.major }]
})

export class CityTraffic {
  private cars: (VehiclePose & { route: ReturnType<typeof track>; s: number; cruise: number })[] = []
  private queues: { next: number; side: number; progress: number; speed: number }[]
  private walkers: {
    route: ReturnType<typeof track>
    center: Point
    speed: number
    phase: number
    id: string
    color: string
  }[] = []
  vehicles: VehiclePose[] = []
  pedestrians: PedestrianSnapshot[] = []

  constructor(seed = 17) {
    const random = randomStream(seed ^ 0x5ab371)
    routes.forEach((route, i) => {
      const count = Math.ceil(route.length / 108)
      for (let j = 0; j < count; j++) {
        const s =
          ((route.length * (j + 1)) / count -
            (i === 0 ? 28 : (route.length / count) * (0.12 + 0.66 * random())) +
            route.length) %
          route.length
        const pose = route.pose(s)
        if (distance(pose, start) < 25 || this.cars.some((other) => distance(other, pose) < 7)) continue
        const style = models[Math.floor(random() * models.length)]
        this.cars.push({
          ...pose,
          route,
          s,
          id: style + '-' + i + '-' + j,
          cruise: 7.3 + random() * 3.6,
          speed: 5.5,
          brake: 0,
          color: style.includes('taxi') ? '#f4f1e9' : colors[Math.floor(random() * colors.length)],
        })
      }
    })
    sidewalks.forEach(({ route, center, busy, major }, i) => {
      const count = Math.floor(route.length / (busy ? 29 : major ? 67 : 155) + random())
      for (let n = 0; n < count; n++) {
        this.walkers.push({
          route,
          center,
          id: 'walk-' + i + '-' + n,
          phase: (route.length * (n + random() * 0.65)) / count,
          speed: 0.84 + random() * 0.79,
          color: shirts[Math.floor(random() * shirts.length)],
        })
      }
    })
    this.queues = crossings.map(({ ends }) => {
      const next = Math.floor(random() * 850)
      const side = random() < 0.5 ? -1 : 1
      return { next, side, progress: -ends[side < 0 ? 0 : 1][1], speed: 1.03 + random() * 0.46 }
    })
  }

  step(player: Point, signals: readonly SignalSnapshot[], tick: number) {
    const phases = new Map(signals.map((s) => [s.id, s.phase]))
    const red = signals.flatMap((s) => (s.phase === 'green' ? [] : [controlsById.get(s.id)!]))
    const local = this.cars.filter((c) => distance(c, player) < 150)
    const people: PedestrianSnapshot[] = []
    for (const { route, center, speed, phase, id, color } of this.walkers) {
      if (
        Math.abs(center.x - player.x) > 60 + route.length / 4 ||
        Math.abs(center.z - player.z) > 60 + route.length / 4
      )
        continue
      const pose = route.pose(tick * DT * speed + phase, 0.2)
      if (distance(pose, player) < 60) people.push({ ...pose, id, color, speed, state: 'walkingAlong' })
    }
    const yieldTo: Point[] = []
    crossings.forEach((crossing, i) => {
      const q = this.queues[i]
      if (tick < q.next || distance(crossing, player) > 85) return
      const { width, control, ends } = crossing
      const [wait] = ends[q.side < 0 ? 0 : 1]
      const [farWait, exit] = ends[q.side < 0 ? 1 : 0]
      const span = width + wait + farWait
      const allowed = control ? phases.get(control.id) === 'red' : true
      const nearCurb = q.progress >= 0 && q.progress < span
      const blocked = [player, ...local].some((p) => {
        if (distance(p, crossing) > 16) return false
        const v = 'speed' in p ? Number(p.speed) : 0
        return distance(p, crossing) < Math.max(3.8, Math.min(15, v * 1.65))
      })
      if (nearCurb && (allowed || q.progress > 0)) yieldTo.push(crossing)
      if (q.progress < 0) q.progress = Math.min(0, q.progress + DT * q.speed)
      else if (q.progress > 0 || (allowed && !blocked)) q.progress = Math.min(span + exit, q.progress + DT * q.speed)
      const side = right(crossing.heading),
        d = (width / 2 + wait - q.progress) * q.side
      people.push({
        id: 'cross-' + i,
        x: crossing.x + side.x * d,
        z: crossing.z + side.z * d,
        heading: crossing.heading - (q.side * Math.PI) / 2,
        speed: q.progress ? q.speed : 0,
        color: shirts[i % shirts.length],
        state:
          q.progress < 0
            ? 'approachingCurb'
            : q.progress === 0
              ? 'waitingToCross'
              : q.progress < span
                ? 'crossing'
                : 'clear',
      })
      if (q.progress >= span + exit) {
        q.progress = -exit
        q.side *= -1
        q.next = tick + (crossing.major ? 550 : 1390) + (i % 11) * 47
      }
    })
    this.pedestrians = people
    this.vehicles = []
    for (const car of this.cars) {
      const visible = distance(car, player) < 150
      let target = car.cruise
      if (visible) {
        const ahead = forward(car.heading),
          side = right(car.heading)
        const turn = angleDelta(car.heading, car.route.pose(car.s + 10).heading)
        target *= 1 - 0.58 * Math.min(1, Math.abs(turn))
        car.indicator = Math.abs(turn) > 0.52 ? (turn > 0 ? 'right' : 'left') : undefined
        function slow(p: Point, margin: number, width: number, leader = 0) {
          const delta = minus(p, car),
            d = dot(delta, ahead)
          if (d <= 0 || d > 32 || Math.abs(dot(delta, side)) > width) return
          const available = Math.max(0, d - margin)
          target = Math.min(target, Math.sqrt(leader ** 2 + 6 * available), available / 1.18 + leader * 0.35)
        }
        slow(player, 5.8, 1.93)
        for (const other of local)
          if (other !== car) slow(other, 5.65, 1.85, Math.max(0, Math.cos(other.heading - car.heading)) * other.speed)
        for (const s of red) if (Math.cos(car.heading - s.heading) > 0.8) slow(s.line, 2.8, s.laneWidth / 2 + 0.2)
        for (const crossing of yieldTo) slow(crossing, 5, 4)
      }
      const brake = target < car.speed - 0.25 || target < 0.2 ? 1 : 0
      car.speed = approach(car.speed, target, (target < car.speed ? 5 : 1.65) * DT)
      car.s = (car.s + car.speed * DT) % car.route.length
      const pose = car.route.pose(car.s)
      const wheelAngle = Math.max(
        -0.54,
        Math.min(0.54, (angleDelta(car.heading, pose.heading) * 2.55) / Math.max(0.01, car.speed * DT)),
      )
      Object.assign(car, pose)
      if (visible) {
        const { id, color, speed, indicator } = car
        this.vehicles.push({ ...pose, id, color, speed, indicator, wheelAngle, brake })
      }
    }
  }
}
