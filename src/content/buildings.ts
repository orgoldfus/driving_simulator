import { NEIGHBORHOOD, type Obstacle } from './neighborhood'
import { BUS_STOPS, DISTRICT_PARKS } from './districts'

export interface BuildingSite extends Obstacle {
  kind: 'building'
  floors: number
  style: number
  shop: 'grocer' | 'bakery' | 'cafe' | 'books' | 'pharmacy' | 'hummus' | 'community' | 'flowers' | 'spices' | 'records' | 'ceramics' | 'cycles' | false
  character?: 'stone' | 'white' | 'civic'
  market?: true
}

const featured = [
  [-19, 18, -Math.PI / 2, 13.7, 12, 5, 0, 'grocer'], [19, 16, Math.PI / 2, 15, 12, 4, 5, 'cafe'],
  [-21, -17, -Math.PI / 2, 15, 12, 4, 2, false], [20, -17, Math.PI / 2, 14, 13, 5, 0, false],
  [-18, -36, -Math.PI / 2, 15, 12, 6, 4, false], [18, -36, Math.PI / 2, 15, 12, 4, 3, false],
  [68, -12.5, 0, 13.8, 8.4, 4, 3, 'bakery'], [80, 13, Math.PI, 13, 8.5, 4, 5, 'cafe'],
  [91, 17.5, Math.PI / 2, 13, 9, 3, 2, false], [116.5, 17.5, Math.PI / 2, 13, 9.6, 4, 0, 'grocer'],
  [48, 13.2, Math.PI, 13, 10, 3, 0, false], [45, -14.6, 0, 15, 12, 5, 5, false],
  [127, -7.2, Math.PI / 2, 10.7, 9.8, 2, 1, false], [134, 4.2, Math.PI / 2, 11.6, 9.1, 3, 5, false],
] as const

const oldTownMarket = [
  [-181.6, 12.45, Math.PI, 11.7, 2, 2, 'bakery'],
  [-169.7, 12.45, Math.PI, 11.9, 3, 3, 'grocer'],
  [-157.45, 12.45, Math.PI, 12.5, 2, 0, 'flowers'],
  [-157.9, 24.1, -Math.PI / 2, 13.1, 3, 1, 'spices'],
  [-157.9, 37.0, -Math.PI / 2, 12.6, 2, 2, 'hummus'],
  [-157.9, 49.6, -Math.PI / 2, 12.5, 3, 0, 'grocer'],
  [-157.9, 62.0, -Math.PI / 2, 12.2, 2, 3, 'books'],
  [-132.45, 16.5, Math.PI / 2, 11.7, 3, 2, 'cafe'],
  [-132.45, 28.4, Math.PI / 2, 11.8, 2, 0, 'pharmacy'],
] as const

function distanceToRoad(x: number, z: number) {
  let nearest = Infinity
  for (const road of NEIGHBORHOOD.roads) {
    for (let i = 1; i < road.points.length; i++) {
      const from = road.points[i - 1]
      const to = road.points[i]
      const dx = to.x - from.x
      const dz = to.z - from.z
      const t = Math.min(1, Math.max(0, ((x - from.x) * dx + (z - from.z) * dz) / (dx * dx + dz * dz)))
      nearest = Math.min(nearest, Math.hypot(x - from.x - dx * t, z - from.z - dz * t) - road.width / 2)
    }
  }
  return nearest
}

function createBuildings(): readonly BuildingSite[] {
  const sites: BuildingSite[] = featured.map(([x, z, heading, width, length, floors, style, shop], index) =>
    ({ id: 'featured-building-' + index, kind: 'building', x, z, heading, width, length, floors, style, shop }))
  for (const [index, [x, z, heading, width, floors, style, shop]] of oldTownMarket.entries()) {
    sites.push({ id: `old-town-market-${index}`, kind: 'building', x, z, heading, width, length: 8.8,
      floors, style, shop, character: 'stone', market: true })
  }
  sites.push({ id: 'community-center', kind: 'building', x: 88, z: 169, heading: -Math.PI / 2,
    width: 21, length: 10.5, floors: 2, style: 8, shop: 'community', character: 'civic' })
  for (const obstacle of NEIGHBORHOOD.obstacles) {
    if (obstacle.kind === 'building') sites.push({ ...obstacle, kind: 'building', floors: 3, style: 2, shop: false })
  }
  const authored = sites.slice()
  let seed = 3819542
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let z = -103; z <= 105; z += 19) {
    for (let x = -115; x <= 137; x += 19) {
      if (Math.abs(x) < 27 && Math.abs(z) < 43) continue
      const bx = x + random() * 2.5
      const bz = z + random() * 2.5
      if (distanceToRoad(bx, bz) < 8 || authored.some(site => Math.hypot(site.x - bx, site.z - bz) < 13)) continue
      if (Math.abs(bx) < 26 || Math.abs(bx + 88) < 24 || Math.abs(bx - 104) < 24 || Math.abs(bz) < 24 || random() > .78) {
        sites.push({
          id: 'block-' + x + '-' + z,
          kind: 'building',
          x: bx,
          z: bz,
          heading: Math.abs(bz) < 26 ? (bz > 0 ? Math.PI : 0) : (bx > 0 ? Math.PI / 2 : -Math.PI / 2),
          width: 9 + random() * 5,
          length: 8 + random() * 3,
          floors: 3 + Math.floor(random() * 4),
          style: Math.floor(random() * 6),
          shop: false,
        })
      }
    }
  }
  const quayShops = ['flowers', 'cafe', 'books', 'bakery', 'spices', 'grocer'] as const
  quayShops.forEach((shop,i) => sites.push({
    id: 'quay-market-' + i, kind: 'building', x: 255+i*12, z: 137.7, heading: 0,
    width: 11.9, length: 9, floors: [3,2,4,3,2,3][i], style: i%4, shop, market: true, character: 'stone',
  }))
  const coreRoads = 12
  for (const road of NEIGHBORHOOD.roads.slice(coreRoads, -1)) {
    const [start, end] = road.points
    const length = Math.hypot(end.x - start.x, end.z - start.z)
    const dx = (end.x - start.x) / length
    const dz = (end.z - start.z) / length
    if (road.id.startsWith('grove')) continue
    const rural = road.id.startsWith('orchard') || road.id.startsWith('lagoon')
    const waterfront = road.id.startsWith('marina-')
    const workshops = /^(kiln|pottery|loom|glass|studio|gallery)/.test(road.id)
    const towers = road.id.startsWith('skyline')
    for (const side of [-1, 1]) {
      for (let along = 15 + random() * 5; along < length - 9; along += (rural ? 64 : towers ? 32 : 17) + random() * 5) {
        const character = waterfront || road.id.startsWith('vineyard') ? 'stone' : workshops ? 'civic' : road.id.startsWith('old-town') || road.id.startsWith('west') || rural || road.id.startsWith('village') ? 'stone'
          : road.id.startsWith('community') || road.id === 'park-extension' || road.id.startsWith('campus') ? 'civic' : 'white'
        const setback = road.width / 2 + (character === 'stone' ? 8.1 : 10.2) + random() * 1.5
        const x = start.x + dx * along + side * dz * setback
        const z = start.z + dz * along - side * dx * setback
        const width = 10 + random() * (character === 'stone' ? 4 : 7)
        const depth = 7.4 + random() * 2.8
        const radius = Math.hypot(width, depth) / 2
        if (Math.max(Math.abs(x), Math.abs(z)) > 425
          || distanceToRoad(x, z) < radius + 1.7
          || sites.some(other => Math.hypot(other.x - x, other.z - z) < Math.max(other.width, other.length) / 2 + radius + 1.1)
          || DISTRICT_PARKS.some(park => Math.abs(park.x - x) < park.width / 2 + radius && Math.abs(park.z - z) < park.length / 2 + radius)
          || BUS_STOPS.some(stop => Math.hypot(stop.x - x, stop.z - z) < radius + 4)) continue
        const styles = character === 'stone' ? [0, 1, 2, 3] : [2, 4, 5, 6, 7]
        const shops: readonly BuildingSite['shop'][] = waterfront ? ['cafe','bakery','flowers','hummus'] : workshops ? ['records','ceramics','cycles','cafe','flowers'] : character === 'stone'
          ? ['hummus', 'bakery', 'books']
          : ['cafe', 'pharmacy', 'grocer']
        sites.push({
          id: `frontage-${road.id}-${side}-${Math.round(along)}`,
          kind: 'building', x, z, heading: Math.atan2(side * dz, side * dx),
          width, length: depth, character,
          floors: towers ? 8 + Math.floor(random() * 6) : character === 'stone' ? 2 + Math.floor(random() * 2)
            : character === 'civic' ? 2 + Math.floor(random() * 3) : 4 + Math.floor(random() * 4),
          style: styles[Math.floor(random() * styles.length)],
          shop: random() > (waterfront ? .12 : workshops ? .32 : road.id.startsWith('village') || road.id.includes('promenade') || road.id.startsWith('old-town') ? .62 : .94)
            ? shops[Math.floor(random() * shops.length)] : false,
        })
      }
    }
  }
  sites.push({ id: 'olive-school', kind: 'building', x: -88, z: -126, heading: 0,
    width: 23, length: 10, floors: 3, style: 6, shop: false, character: 'civic' })

  // Fill vacant street frontages after the authored sites and parks are known.
  for (const road of NEIGHBORHOOD.roads.slice(0, coreRoads)) {
    const [a, b] = road.points
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    const dx = (b.x - a.x) / length
    const dz = (b.z - a.z) / length
    for (const side of [-1, 1]) {
      for (let along = 16; along < length - 12; along += 15 + random() * 6) {
        const width = 10 + random() * 4
        const depth = 8 + random() * 2
        const offset = road.width / 2 + depth / 2 + 4.8 + random() * 4
        const x = a.x + dx * along + side * dz * offset
        const z = a.z + dz * along - side * dx * offset
        const radius = Math.hypot(width, depth) / 2
        if (distanceToRoad(x, z) < radius + 1.2 ||
          sites.some(site => Math.hypot(site.x - x, site.z - z) < radius + Math.hypot(site.width, site.length) / 2 + 1)) continue
        sites.push({ id: `infill-${road.id}-${side}-${Math.round(along)}`, kind: 'building',
          x, z, heading: Math.atan2(side * dz, side * dx), width, length: depth,
          floors: 2 + Math.floor(random() * 4), style: Math.floor(random() * 9),
          shop: random() < .24 ? (side === 1 ? 'pharmacy' : 'bakery') : false })
      }
    }
  }
  // Two office podiums face the west entrance to the business district.
  for (const [x, floors] of [[275,14], [316,11]]) {
    sites.push({ id: 'office-' + x, kind: 'building', x, z: -134, heading: 0,
      width: 25, length: 19, floors, style: 6, shop: false })
  }
  return sites
}

export const BUILDINGS = createBuildings()
