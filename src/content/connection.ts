import type { Point } from '../sim/types'

// The same point in the local coordinates of each district. Both maps use
// metres, +x east, +z south. Keep imported street coordinates untouched.
export const boulevard = { x: 1375.75, z: -29.61 }
export const orchard = { x: -440, z: 0 }
export const linkWidth = 6.5
export const linkRoad = 'orchard-link'

export function inDistrict<T extends Point>(p: T, toCity: boolean): T {
  const sign = toCity ? 1 : -1
  return { ...p, x: p.x + sign * (boulevard.x - orchard.x), z: p.z + sign * (boulevard.z - orchard.z) }
}

export function crossesLink(p: Point, city: boolean) {
  const gate = city ? boulevard : orchard
  return Math.abs(p.z - gate.z) < linkWidth / 2 && (city ? p.x > gate.x : p.x < gate.x)
}
