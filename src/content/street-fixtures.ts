import { BUILDINGS } from './buildings'
import { BUS_STOPS, DISTRICT_SIGNS, type DistrictName } from './districts'
import { NEIGHBORHOOD, PARKING_BAYS } from './neighborhood'
import { overlapsPavement } from './pavement'

interface Fixture {
  id: string
  x: number
  z: number
  heading: number
  width: number
  length: number
  height: number
  shape: 'circle' | 'rectangle'
}

type StreetFixture =
  | (Fixture & { kind: 'tree'; scale: number; palm: boolean })
  | (Fixture & { kind: 'signal'; controlId: string; far: boolean })
  | (Fixture & { kind: 'oneWay' | 'noEntry' })
  | (Fixture & { kind: 'speed'; limit: number })
  | (Fixture & { kind: 'control'; sign: 'stop' | 'yield' })
  | (Fixture & { kind: 'crossing' })
  | (Fixture & { kind: 'direction'; district: DistrictName; arrow: 'up' | 'right' })
  | (Fixture & { kind: 'bus-stop'; district: DistrictName })
  | (Fixture & { kind: 'streetlight' | 'bollard' | 'planter' | 'bench' | 'bin' | 'fence' })

function circle(id: string, x: number, z: number, diameter: number, height: number, heading = 0): Fixture {
  return { id, x, z, heading, width: diameter, length: diameter, height, shape: 'circle' }
}

function rectangle(id: string, x: number, z: number, width: number, length: number, height: number, heading = 0): Fixture {
  return { id, x, z, heading, width, length, height, shape: 'rectangle' }
}

function overBuilding(x: number, z: number) {
  return BUILDINGS.some(site => {
    const c = Math.cos(site.heading)
    const s = Math.sin(site.heading)
    const dx = x - site.x
    const dz = z - site.z
    return Math.abs(dx * c + dz * s) < site.width / 2 + .65 && Math.abs(-dx * s + dz * c) < site.length / 2 + .65
  })
}

const signalPosts: Record<string, { advance: number; nearHeight: number; far: readonly [number, number] }> = {
  'market-west-signal': { advance: 7.55, nearHeight: 2.75, far: [109.2, -4.91] },
  'market-north-signal': { advance: 4.28, nearHeight: 2.27, far: [108.55, 5.95] },
  'market-south-signal': { advance: 7.23, nearHeight: 2.65, far: [99.45, -5.95] },
}

function createStreetFixtures(): readonly StreetFixture[] {
  const fixtures: StreetFixture[] = []
  const tree = (id: string, x: number, z: number, scale: number, palm: boolean): StreetFixture =>
    ({ ...circle(id, x, z, .334 * scale, (palm ? 7.5 : 3.75) * scale), kind: 'tree', scale, palm })

  for (const control of NEIGHBORHOOD.controls) {
    const { id, x, z, heading, kind } = control
    if (kind !== 'signal') {
      fixtures.push({ ...circle(id, x, z, .114, 2.3, heading), kind: 'control', sign: kind })
      continue
    }
    const { advance, nearHeight, far: [farX, farZ] } = signalPosts[id]
    const nearX = x + advance * Math.sin(heading)
    const nearZ = z - advance * Math.cos(heading)
    fixtures.push(
      { ...circle(id + '-near-post', nearX, nearZ, .17, nearHeight, heading), kind: 'signal', controlId: id, far: false },
      { ...circle(id + '-far-post', farX, farZ, .19, 4.1, heading), kind: 'signal', controlId: id, far: true },
    )
  }
  for (const crossing of NEIGHBORHOOD.crossings) {
    const { id, x, z, width, heading } = crossing
    const rx = Math.cos(heading)
    const rz = Math.sin(heading)
    const fx = Math.sin(heading)
    const fz = -Math.cos(heading)
    const sidewalk = width / 2 + (id === 'school-north-crossing' ? 1.72 : .33)
    const signInset = id === 'market-west-crossing' ? 1.34 : sidewalk - width / 2
    const along = id === 'market-west-crossing' ? 1.35 : .65
    const signSide = width / 2 + signInset
    for (const side of id === 'market-west-crossing' ? [1] : [-1, 1]) {
      fixtures.push({ ...circle(id + '-sign-' + side, x + side * (rx * signSide - fx * along),
        z + side * (rz * signSide - fz * along), .082, 2.34, side === 1 ? heading : heading + Math.PI), kind: 'crossing' })
    }
    for (const side of [-1, 1]) {
      for (const offset of [-1, 1]) {
        fixtures.push({ ...circle(id + '-bollard-' + side + '-' + offset,
          x + side * rx * sidewalk + offset * fx * (crossing.length / 2 + .72),
          z + side * rz * sidewalk + offset * fz * (crossing.length / 2 + .72), .13, .92), kind: 'bollard' })
      }
    }
  }

  for (const [routeId, x, z, heading] of [['school-north', -82.2, -39, 0], ['lookout-east', 64, 4.8, Math.PI / 2]] as const) {
    const route = NEIGHBORHOOD.roads.find(road => road.id === routeId)!
    fixtures.push({ ...circle(routeId + '-limit', x, z, .09, 2.1, heading), kind: 'speed', limit: route.limit })
  }
  for (const [routeId, x, z, heading] of [
    ['campus-gate', 5, -258, 0],
    ['village-lane', -92.6, 233, Math.PI],
    ['skyline-link', 250, -104.2, Math.PI / 2],
    ['orchard-lane', -236, -4.5, -Math.PI / 2],
    ['old-town-gate', -181, 4.35, Math.PI / 2],
    ['old-town-shops', -103, -4.35, -Math.PI / 2],
    ['promenade-central', 222.55, -91, Math.PI],
    ['ridge-center', 16, -205.65, Math.PI / 2],
    ['ridge-west', -18, -216.35, -Math.PI / 2],
    ['community-extension', 99.2, 124, Math.PI],
  ] as const) {
    const route = NEIGHBORHOOD.roads.find(road => road.id === routeId)!
    fixtures.push({ ...circle(routeId + '-limit', x, z, .09, 2.1, heading), kind: 'speed', limit: route.limit })
  }
  for (const route of NEIGHBORHOOD.roads) {
    if (route.id === 'olive-circle') continue
    const [a, b] = route.points
    const heading = Math.atan2(b.x - a.x, a.z - b.z)
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    for (const reverse of [false, true]) {
      const start = reverse ? b : a
      const yaw = heading + (reverse ? Math.PI : 0)
      const post = (along: number, side = 1) => {
        const inset = side * (route.width / 2 + .65)
        return circle(route.id + '-' + along + '-' + side + '-' + reverse,
          start.x + along * Math.sin(yaw) + inset * Math.cos(yaw),
          start.z - along * Math.cos(yaw) + inset * Math.sin(yaw), .09, 2.4, yaw)
      }
      if (route.oneWay) {
        fixtures.push({ ...post(7), kind: reverse ? 'noEntry' : 'oneWay' })
        if (reverse) {
          fixtures.push({ ...post(7, -1), kind: 'noEntry' })
          continue
        }
      }
      if (length < 32) continue
      const candidate = post(route.oneWay ? 14 : 12)
      if (fixtures.some(f => Math.hypot(f.x - candidate.x, f.z - candidate.z) < (f.kind === 'speed' ? 22 : 2))
        || overlapsPavement(candidate, .1) || PARKING_BAYS.some(b => Math.hypot(b.x - candidate.x, b.z - candidate.z) < 4)) continue
      fixtures.push({ ...candidate, kind: 'speed', limit: route.limit })
    }
  }
  for (const { district, x, z, heading, arrow } of DISTRICT_SIGNS) {
    fixtures.push({ ...circle(`${district}-guide-${x}-${z}`, x, z, .16, 3.0, heading), kind: 'direction', district, arrow })
  }
  for (const { id, x, z, heading } of BUS_STOPS) {
    fixtures.push({ ...rectangle(`${id}-bus-stop`, x, z, 5.2, 1.78, 2.48, heading + Math.PI / 2), kind: 'bus-stop', district: id })
  }

  for (const side of [-1, 1]) {
    fixtures.push({ ...rectangle('school-fence-' + side, -88 + side * 6.7, -118.25, 9.8, .42, 1.9), kind: 'fence' })
  }

  const planters = [
    [-10, 17, Math.PI / 2], [9.8, 18, Math.PI / 2], [10.8, -17, Math.PI / 2], [-10.5, -19, Math.PI / 2],
    [76, -7.8, 0], [67, 7.8, 0], [87, 8.5, 0], [118, 10.5, Math.PI / 2], [110.7, -14.8, Math.PI / 2],
  ] as const
  planters.forEach(([x, z, heading], index) => {
    const large = index >= 4
    fixtures.push({ ...rectangle('planter-' + index, x, z, large ? 7.1 : 6.2, large ? 1.24 : 1.36,
      large ? .55 : .60, heading), kind: 'planter' })
    if (!large) fixtures.push(tree('planter-tree-' + index, x, z, 1.08, index === 3))
  })

  fixtures.push({ ...rectangle('market-plaza-planter', 113.2, 0, 10.4, 1.64, .56, Math.PI / 2), kind: 'planter' })
  fixtures.push(tree('market-plaza-north-tree', 114.5, -4.15, .86, false),
    tree('market-plaza-south-palm', 114.4, 4.16, .93, true))

  for (const [x, z, heading] of [[-7.3, 26.2, -Math.PI / 2], [8.4, -25.7, Math.PI / 2], [82, 6.76, 0], [110.1, 12.5, Math.PI / 2]]) {
    const id = 'bench-' + x + '-' + z
    fixtures.push({ ...rectangle(id, x, z, 1.82, .63, .91, heading), kind: 'bench' })
    fixtures.push({ ...circle(id + '-bin', x + 1.45 * Math.cos(heading), z + 1.45 * Math.sin(heading), .48, .78), kind: 'bin' })
  }

  NEIGHBORHOOD.roads.forEach((route, roadIndex) => {
    if (route.id === 'olive-circle') return
    const [a, b] = route.points
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    const u = (b.x - a.x) / length
    const v = (b.z - a.z) / length
    for (let step = 2; step < length - 2; step++) {
      const x = a.x + u * (step + .5)
      const z = a.z + v * (step + .5)
      for (const side of [-1, 1]) {
        const expansion = roadIndex >= 12
        const candidateTree = step % (expansion ? 19 : 9) === (side === 1 ? 2 : 6)
        const candidateLamp = step % (expansion ? 27 : 23) === 7
        if (!candidateTree && !candidateLamp) continue
        const edge = route.width / 2 + (candidateTree ? 2.64 : .76)
        const jitter = candidateTree ? 1.65 * Math.sin(step * 3.1 + roadIndex * 7 + side) : side * 2.3
        const px = x + v * side * edge + jitter * u
        const pz = z - u * side * edge + jitter * v
        if (PARKING_BAYS.some(bay => Math.hypot(bay.x - px, bay.z - pz) < 4.4)) continue
        if (overBuilding(px, pz) || NEIGHBORHOOD.junctions.some(j => Math.hypot(px - j.x, pz - j.z) < j.radius + 4)
          || NEIGHBORHOOD.crossings.some(c => Math.hypot(px - c.x, pz - c.z) < c.width * .73)
          || fixtures.some(fixture => Math.hypot(px - fixture.x, pz - fixture.z) < (fixture.kind === 'planter' ? 3.8 : 1.6))) continue
        const id = route.id + '-' + step + '-' + side
        const variation = (step * 11 + roadIndex * 13 + side * 3) % 19
        const fixture: StreetFixture = candidateTree
          ? tree('tree-' + id, px, pz, .70 + variation * .034, variation === 3)
          : { ...circle('streetlight-' + id, px, pz, .122, 5.6, Math.atan2(v * side, u * side)), kind: 'streetlight' }
        if (!overlapsPavement(fixture, fixture.width / 2)) fixtures.push(fixture)
      }
    }
  })
  return fixtures
}

export const STREET_FIXTURES = createStreetFixtures()
