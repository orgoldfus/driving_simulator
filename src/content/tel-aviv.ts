import { boulevard, linkWidth } from './connection'
import paving from './city-paving.json'
import walkChanges from './city-walks.json'
import layout from './street-fronts.json'
import data from './tel-aviv.json'
import { angleBetween, angleDelta, distance, project, type Body } from '../sim/geometry'
import type { NavigationSnapshot, Point, Pose, SignalSnapshot } from '../sim/types'
import type { Road } from './neighborhood'

const detours: Record<number, number[][]> = layout.detours
const clearPaths: Record<number, number[][][]> = walkChanges
const clearPaving: Record<number, number[][][]> = paving
export const city = {
  ...data,
  // Remove the rounded curb closing the east end, in both rendering and physics.
  curbs: data.curbs.flatMap(ring => {
    const first = ring.findIndex(([x, z]) => x > boulevard.x && Math.abs(z - boulevard.z) < 4)
    if (first < 0) return [ring]
    const last = ring.findIndex(([x], i) => i > first && x < boulevard.x - 1)
    return last > first ? [ring.slice(0, first), ring.slice(last - 1)] : [ring]
  }),
  paths: data.paths.flatMap((path, i) => (clearPaving[i] ?? [path.p]).map((p) => ({ ...path, p }))),
  walks: data.walks.flatMap((walk, i) => (clearPaths[i] ?? [detours[i] ?? walk.p]).map((p) => ({ ...walk, p }))),
}
export const places = {
  dizengoff: { en: 'Dizengoff Square', he: 'כיכר דיזנגוף', x: 7, z: 123 },
  meir: { en: 'Meir Park', he: 'גן מאיר', x: -118, z: 801 },
  rabin: { en: 'Rabin Square', he: 'כיכר רבין', x: 700, z: -90 },
  habima: { en: 'Habima', he: 'הבימה', x: 480, z: 640 },
  gordon: { en: 'Gordon Beach', he: 'חוף גורדון', x: -540, z: -430 },
  center: { en: 'Dizengoff Center', he: 'דיזנגוף סנטר', x: 177, z: 520 },
}
export const start = { x: -3.4, z: 40, heading: 2.971, telAviv: true }
export const point = ([x, z]: number[]) => ({ x, z })
export const streets = data.roads.map((r, i) => ({
  id: 'ta-' + i,
  points: r.p.map(point),
  width: r.w,
  limit: r.limit,
  oneWay: r.one,
}))
export const parked = [...data.cars, ...layout.parking].map(([x, z, heading], i) => ({
  x,
  z,
  heading,
  id: 'park-' + i,
  speed: 0,
  brake: 0,
  color: ['#e3e2de', '#939799', '#353d49', '#eeeae5', '#6c8196', '#982e30'][i % 6],
}))

// Index short stretches by cell. Junction nodes are shared by exact projected coordinates.
type Edge = { a: Point; b: Point; road: Road; heading: number; length: number }
const cells = new Map<string, Edge[]>()
const bodies = new Map<string, Body[]>()
const key = (p: Point) => p.x + ',' + p.z
const cell = (p: Point) => Math.floor(p.x / 40) + ',' + Math.floor(p.z / 40)
function index<T>(map: Map<string, T[]>, item: T, a: Point, b: Point, margin: number) {
  for (let i = Math.floor((Math.min(a.x, b.x) - margin) / 40); i <= Math.floor((Math.max(a.x, b.x) + margin) / 40); i++)
    for (
      let j = Math.floor((Math.min(a.z, b.z) - margin) / 40);
      j <= Math.floor((Math.max(a.z, b.z) + margin) / 40);
      j++
    ) {
      const k = i + ',' + j
      if (!map.has(k)) map.set(k, [])
      map.get(k)!.push(item)
    }
}
const incoming = new Map<string, Edge[]>()
function connect(edge: Edge) {
  const k = key(edge.b)
  if (!incoming.has(k)) incoming.set(k, [])
  incoming.get(k)!.push(edge)
}
for (const road of streets)
  road.points.slice(1).forEach((b, i) => {
    const a = road.points[i],
      length = distance(a, b)
    if (!length) return
    const edge = { a, b, road, heading: angleBetween(a, b), length }
    index(cells, edge, a, b, 12)
    const entry = road.points[0]
    const connector = entry.x === boulevard.x && entry.z === boulevard.z
    if ([a, b].some((p) => p.x < -800 || (p.x > 1100 && !connector) || Math.abs(p.z) > 1140)) return
    connect(edge)
    if (!road.oneWay) connect({ ...edge, a: b, b: a, heading: angleBetween(b, a) })
  })
for (const car of parked) index(bodies, { ...car, width: 1.78, length: 4.11 }, car, car, 6)
export const barriers: Body[] = []
let curbId = 0
function barrier(a: Point, b: Point, edge = false) {
  const body = {
    x: (a.x + b.x) / 2,
    z: (a.z + b.z) / 2,
    heading: angleBetween(a, b),
    width: 0.15,
    length: distance(a, b),
    id: 'curb-' + curbId++,
  }
  index(bodies, body, a, b, 4)
  if (edge) barriers.push(body)
}
for (const ring of city.curbs) for (let i = 1; i < ring.length; i++) barrier(point(ring[i - 1]), point(ring[i]))
const corners = [
  [-800, -1140],
  [1100, -1140],
  [1100, 1140],
  [-800, 1140],
].map(point)
corners.forEach((a, i) => {
  const b = corners[(i + 1) % 4]
  if (i !== 1) return barrier(a, b, true)
  // Leave the boulevard and its junction with Breinin open.
  barrier(a, { x: a.x, z: -58.2 }, true)
  barrier({ x: a.x, z: -45 }, b, true)
})
for (const side of [-1, 1]) {
  const end = { x: boulevard.x, z: boulevard.z + side * linkWidth / 2 }
  barrier(end, { ...end, x: end.x + 4 })
}
export const nearby = (p: Point) => bodies.get(cell(p)) ?? []
export function cityMatch(p: Pose, previous?: Road) {
  let score = Infinity,
    best!: { road: Road; heading: number; progress: number; distance: number; edge: Edge }
  for (const edge of cells.get(cell(p)) ?? []) {
    const hit = project(p, edge.a, edge.b)
    const align = Math.cos(p.heading - edge.heading)
    const s = hit.distance + (1 - Math.abs(align)) * 2 - (edge.road === previous ? 0.3 : 0)
    if (s < score) {
      score = s
      best = { ...hit, road: edge.road, heading: edge.heading, edge }
    }
  }
  return best
}

export class CityNavigator {
  private next = new Map<string, Edge>()
  private end = ''
  private destination: string | null = null
  private through = false
  select(id: string | null, waypoint?: Point) {
    this.next.clear()
    this.destination = id
    this.through = !!waypoint
    const goal = waypoint ?? places[id as keyof typeof places]
    if (!goal) return
    let closest = Infinity,
      end = ''
    for (const [k, edges] of incoming) {
      const d = distance(edges[0].b, goal)
      if (d < closest) {
        closest = d
        end = k
      }
    }
    this.end = end
    const cost = new Map([[end, 0]])
    const queue = [end]
    for (let i = 0; i < queue.length; i++) {
      const k = queue[i]
      for (const e of incoming.get(k) ?? []) {
        const from = key(e.a),
          total = cost.get(k)! + e.length
        if ((cost.get(from) ?? Infinity) <= total) continue
        cost.set(from, total)
        this.next.set(from, e)
        queue.push(from)
      }
    }
  }
  update(p: Pose) {
    const destination = this.destination
    const none = { guidance: null, arrived: false }
    if (!destination) return none
    const { edge } = cityMatch(p)
    const route: Point[] = [p]
    let node = !edge.road.oneWay && Math.cos(edge.heading - p.heading) < 0 ? edge.a : edge.b
    route.push(node)
    let bearing = Math.cos(edge.heading - p.heading) < 0 ? edge.heading + Math.PI : edge.heading,
      meters = distance(p, node)
    let maneuver: NavigationSnapshot['maneuver'] = 'straight'
    while (this.next.has(key(node))) {
      const e = this.next.get(key(node))!
      if (maneuver === 'straight') {
        const turn = angleDelta(bearing, e.heading)
        if (Math.abs(turn) > 0.6) maneuver = turn > 0 ? 'right' : 'left'
        else meters += e.length
      }
      bearing = e.heading
      node = e.b
      route.push(node)
    }
    if (key(node) !== this.end) return none
    const arrived = !this.through && distance(p, node) < 12
    if (arrived) {
      this.destination = null
      maneuver = 'arrive'
    }
    return { guidance: { destination, route, distance: meters, maneuver, rerouted: false }, arrived }
  }
}
export function orientation([i, x, z]: number[]) {
  const pts = streets[i].points
  const n = pts.findIndex((p) => p.x === x && p.z === z)
  return angleBetween(pts[Math.max(n - 1, 0)], pts[Math.min(n + 1, pts.length - 1)])
}
export const lights = data.lights
  .flatMap((entry, i) => {
    const [j, x, z] = entry,
      road = streets[j],
      h = orientation(entry)
    // The imported terminal signal has no cross street in the joined map.
    if (x === boulevard.x && z === boulevard.z) return []
    const first = road.points[0],
      last = road.points.at(-1)!
    const incoming: number[] = []
    if (first.x !== x || first.z !== z) incoming.push(h)
    if (!road.oneWay && (last.x !== x || last.z !== z)) incoming.push(h + Math.PI)
    return incoming.map((heading, k) => {
      const offset = road.oneWay ? 0 : road.width / 4
      const line = {
        x: x - 4.5 * Math.sin(heading) + offset * Math.cos(heading),
        z: z + 4.5 * Math.cos(heading) + offset * Math.sin(heading),
      }
      return {
        id: 'light-' + i + '-' + k,
        x,
        z,
        heading,
        w: road.width,
        line,
        laneWidth: road.oneWay ? road.width : road.width / 2,
      }
    })
  })
  .filter((s, i, all) => !all.slice(0, i).some((t) => distance(s, t) < 14 && Math.cos(s.heading - t.heading) > 0.7))
export const controlsById = new Map(lights.map((s) => [s.id, s]))
export function citySignals(tick: number, p: Point): SignalSnapshot[] {
  return lights
    .filter((s) => distance(s, p) < 210)
    .map((s) => {
      const t = (tick / 60 + (Math.abs(Math.cos(s.heading)) < 0.707 ? 25 : 0)) % 50
      return { id: s.id, phase: t < 20 ? 'green' : t < 23 ? 'amber' : t < 49 ? 'red' : 'redAmber' }
    })
}
